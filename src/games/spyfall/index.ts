import {
    ConfigError, ConfigField, GameContext, GameDefinition, GameOutcome, GameRecord, Moment, PUBLIC, PlayerId, ReactionFrequency,
    SPECTATORS, Seat, collectReactions, isTone, only, reactionFrequencyField, readConfigFields,
} from "../../engine";
import { LocationPack, LocationStore } from "./locations";
import * as P from "./prompts";

export { LocationStore, BUILT_IN_LOCATIONS, type LocationPack } from "./locations";

export interface SpyfallConfig {
    rounds: number;
    location: string;
    reactionFrequency: ReactionFrequency;
    allowAccusations: boolean;
}

type Team = "spy" | "civilians";

/** Tone for a core event, only when the player gave a known one */
const tone = (value: string | undefined) => (isTone(value) ? { tone: value } : {});

export function createSpyfall(store: LocationStore): GameDefinition<SpyfallConfig> {
    const configFields = (): ConfigField[] => [
        { key: "rounds", label: "Question rounds", type: "number", default: 9, min: 1, max: 30, help: "Each round is one question and one answer." },
        {
            key: "location", label: "Location", type: "select", default: "random",
            options: [{ value: "random", label: "Random" }, ...store.names().map(n => ({ value: n, label: n }))],
        },
        reactionFrequencyField("sometimes"),
        { key: "allowAccusations", label: "Allow accusations (once per player)", type: "boolean", default: true },
    ];

    return {
        id: "spyfall",
        name: "Spyfall",
        version: "2026.10.1",
        tagline: "Everyone knows the location - except the spy.",
        description: "Players take turns questioning each other about a secret location. Civilians try to expose the spy without giving the location away; the spy bluffs and listens for clues.",
        rules: [
            "Everyone but the spy gets the same location and a role there.",
            "Players question each other in a chain: whoever answers asks next.",
            "Once everyone has answered, a player may accuse someone instead (once per game); the spy may guess the location.",
            "When the rounds run out, everyone votes. A tie lets the spy escape.",
            "A caught spy still wins by naming the location.",
        ],
        minPlayers: 3,
        maxPlayers: 8,
        minutes: [3, 8],
        tags: ["hidden role", "questions", "one vs many"],
        configFields,
        presets: () => [
            { id: "quick", name: "Quick round", description: "5 questions, few reactions", config: { rounds: 5, reactionFrequency: "rare" } },
            { id: "classic", name: "Classic", description: "9 questions, the default", config: { rounds: 9, reactionFrequency: "sometimes" } },
            { id: "marathon", name: "Marathon", description: "15 questions, lively table", config: { rounds: 15, reactionFrequency: "frequent" } },
        ],
        parseConfig(raw) {
            const location = raw.location;
            if (typeof location === "string" && location && location !== "random" && !store.find(location)) {
                throw new ConfigError(`Unknown location "${location}"`);
            }
            const config = readConfigFields(configFields(), raw) as unknown as SpyfallConfig;
            return config;
        },
        run: ctx => new SpyfallRound(ctx, store).play(),
        findMoments,
    };
}

class SpyfallRound {
    private readonly pack: LocationPack;
    private readonly locationNames: string[];
    private readonly spy: Seat;
    private readonly secrets = new Map<PlayerId, P.SpyfallSecret>();
    private accusations = 0;

    constructor(private readonly ctx: GameContext<SpyfallConfig>, store: LocationStore) {
        const { config, rng, players } = ctx;
        const pack = config.location === "random" ? rng.pick(store.all()) : store.find(config.location);
        if (!pack) throw new Error(`Location "${config.location}" no longer exists`);
        this.pack = pack;
        this.locationNames = store.names();
        this.spy = rng.pick(players);

        const roles = rng.shuffle(pack.roles);
        let next = 0;
        for (const p of players) {
            this.secrets.set(p.id, p.id === this.spy.id ? { spy: true } : { spy: false, location: pack.location, role: roles[next++] ?? "Visitor" });
        }
    }

    private secret(id: PlayerId): P.SpyfallSecret {
        return this.secrets.get(id)!;
    }

    private byName(name: string): Seat {
        const seat = this.ctx.players.find(p => p.name === name);
        if (!seat) throw new Error(`Unknown player "${name}"`);
        return seat;
    }

    private others(id: PlayerId): Seat[] {
        return this.ctx.players.filter(p => p.id !== id);
    }

    async play(): Promise<GameOutcome> {
        const { ctx, pack, spy } = this;
        const { config, players, rng } = ctx;
        const names = players.map(p => p.name);

        await ctx.brief(Object.fromEntries(players.map(p => [p.id, {
            prompt: P.systemPrompt(p.name, this.secret(p.id), this.locationNames, names),
            summary: P.secretSummary(this.secret(p.id)),
        }])));

        const civilians = players.filter(p => p.id !== spy.id).map(p => p.id);
        ctx.emit("board.status", { entries: [{ key: "location", label: "Location", value: "???" }] });
        ctx.emit("board.status", { entries: [{ key: "location", label: "Location", value: pack.location }] }, { visibility: only(...civilians) });
        ctx.emit("board.status", { entries: [{ key: "location", label: "Location", value: pack.location }, { key: "spy", label: "Spy", value: spy.name }] }, { visibility: SPECTATORS });
        for (const p of players) {
            const s = this.secret(p.id);
            ctx.emit("player.status", { playerId: p.id, label: s.spy ? "🕵️ Spy" : s.role }, { visibility: SPECTATORS });
        }

        const answered = new Set<PlayerId>();
        const accused = new Set<PlayerId>();
        let unlocked = false;
        let asker = rng.pick(players);
        let lastAsker: PlayerId | null = null;
        ctx.narrate(`🚀 ${asker.name} asks the first question.`);

        for (let round = 1; round <= config.rounds; round++) {
            ctx.phase("round", `Round ${round}`, { round, totalRounds: config.rounds });
            const secret = this.secret(asker.id);

            if (unlocked) {
                const canAccuse = config.allowAccusations && !accused.has(asker.id);
                if (secret.spy || canAccuse) {
                    const { ACTION } = await ctx.decide(asker.id, P.chooseActionSpec(secret, canAccuse));
                    if (ACTION === "guess") return this.spyGuess("early");
                    if (ACTION === "accuse") {
                        accused.add(asker.id);
                        const result = await this.accusation(asker);
                        if (result) return result;
                        lastAsker = asker.id;
                        asker = rng.pick(this.others(asker.id));
                        continue;
                    }
                }
            }

            // Don't bounce the question straight back to whoever just asked (when there's a choice)
            const targets = this.others(asker.id).filter(p => players.length < 3 || p.id !== lastAsker);
            const ask = await ctx.decide(asker.id, P.askSpec(secret, targets.map(t => t.name)));
            const target = this.byName(ask.TARGET);
            ctx.say(asker.id, ask.QUESTION, "question", { to: target.id, tone: ask.TONE, text: `❓ ${asker.name} → ${target.name}: "${ask.QUESTION}"` });
            await this.react(asker, ask.QUESTION, "question", [target.id]);

            const { ANSWER, TONE: answerTone } = await ctx.decide(target.id, P.answerSpec(this.secret(target.id), asker.name, ask.QUESTION));
            ctx.say(target.id, ANSWER, "answer", { to: asker.id, tone: answerTone, text: `💬 ${target.name}: "${ANSWER}"` });
            answered.add(target.id);
            if (!unlocked && answered.size >= players.length) {
                unlocked = true;
                ctx.narrate(`🔓 Everyone has answered! On their turn, players may now ${config.allowAccusations ? "ACCUSE someone (once each), and " : ""}the spy may GUESS the location.`);
            }
            await this.react(target, ANSWER, "answer", [asker.id]);

            lastAsker = asker.id;
            asker = target;
        }

        return this.finalVote();
    }

    private async react(author: Seat, content: string, what: string, exclude: PlayerId[]): Promise<void> {
        await collectReactions(this.ctx, {
            authorId: author.id,
            content,
            what,
            frequency: this.ctx.config.reactionFrequency,
            exclude,
            focus: id => P.reactionFocus(this.secret(id), author.name),
        });
    }

    private async accusation(accuser: Seat): Promise<GameOutcome | null> {
        const { ctx, spy } = this;
        const ballot = `accusation-${++this.accusations}`;
        const acc = await ctx.decide(accuser.id, P.accuseSpec(this.others(accuser.id).map(p => p.name)));
        const accused = this.byName(acc.TARGET);

        ctx.phase("accusation", `Accusation: ${accuser.name} vs ${accused.name}`);
        ctx.say(accuser.id, acc.REASON, "accusation", { to: accused.id, tone: acc.TONE, text: `🚨 ${accuser.name} accuses ${accused.name}: "${acc.REASON}"` });
        const { DEFENSE, TONE: defenseTone } = await ctx.decide(accused.id, P.defenseSpec(this.secret(accused.id), accuser.name, acc.REASON));
        ctx.say(accused.id, DEFENSE, "defense", { to: accuser.id, tone: defenseTone, text: `🛡️ ${accused.name}: "${DEFENSE}"` });

        const voters = ctx.players.filter(p => p.id !== accuser.id && p.id !== accused.id);
        const ballots = await ctx.decideAll(voters.map(v => [v.id, P.accusationVoteSpec(this.secret(v.id), accuser.name, accused.name, DEFENSE)]));

        let yes = 1, no = 1;
        ctx.emit("vote.cast", { ballot, voterId: accuser.id, choice: "YES", reason: "(accuser)" }, { text: `⚖️ ${accuser.name}: YES (accuser)` });
        ctx.emit("vote.cast", { ballot, voterId: accused.id, choice: "NO", reason: "(accused)" }, { text: `⚖️ ${accused.name}: NO (accused)` });
        for (const [voterId, v] of ballots) {
            if (v.VOTE === "YES") yes++; else no++;
            ctx.emit("vote.cast", { ballot, voterId, choice: v.VOTE, reason: v.REASON, ...tone(v.TONE) }, { text: `⚖️ ${ctx.name(voterId)}: ${v.VOTE} - "${v.REASON}"` });
        }

        const majority = Math.floor(ctx.players.length / 2) + 1;
        const convicted = yes >= majority;
        ctx.emit("vote.tallied", {
            ballot, title: `Convict ${accused.name}?`, counts: { YES: yes, NO: no }, margin: Math.abs(yes - no),
            outcome: convicted ? `${accused.name} is convicted` : `${accused.name} walks free`,
        }, { text: `📊 ${yes} YES, ${no} NO (need ${majority}) - ${convicted ? `${accused.name} is convicted!` : "not enough votes."}` });
        ctx.emit("spyfall.accusation", {
            accuserId: accuser.id, accusedId: accused.id, spyId: spy.id, convicted, accusedWasSpy: accused.id === spy.id, yes, no,
        }, { visibility: SPECTATORS });

        if (!convicted) {
            ctx.narrate("❌ The accusation fails. The game goes on...");
            return null;
        }
        if (accused.id === spy.id) {
            ctx.narrate(`🎯 ${spy.name} WAS the spy! But they get one last chance to name the location...`, { tone: "dramatic" });
            return this.spyGuess("caught");
        }
        ctx.narrate(`😱 ${accused.name} was innocent!`, { tone: "dramatic" });
        return this.finish("spy", `The group convicted ${accused.name}, but the spy was ${spy.name}`);
    }

    private async finalVote(): Promise<GameOutcome> {
        const { ctx, spy } = this;
        ctx.phase("vote", "Final vote");
        const ballots = await ctx.decideAll(ctx.players.map(p => [p.id, P.finalVoteSpec(this.others(p.id).map(o => o.name))]));

        const counts: Record<string, number> = {};
        for (const [voterId, v] of ballots) {
            counts[v.VOTE] = (counts[v.VOTE] ?? 0) + 1;
            ctx.emit("vote.cast", { ballot: "final", voterId, choice: v.VOTE, reason: v.WHY, ...tone(v.TONE) }, { text: `🗳️ ${ctx.name(voterId)} votes ${v.VOTE} - "${v.WHY}"` });
        }
        const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
        const tie = ranked.length > 1 && ranked[0][1] === ranked[1][1];
        const margin = ranked[0][1] - (ranked[1]?.[1] ?? 0);
        const accusedName = tie ? null : ranked[0][0];
        ctx.emit("vote.tallied", {
            ballot: "final", title: "Who is the spy?", counts, margin,
            outcome: accusedName ? `${accusedName} is accused` : "A tie - nobody is accused",
        }, { text: `⚖️ VERDICT: ${accusedName ? `the group accuses ${accusedName}!` : "a tie! The group is paralyzed by doubt."}` });

        if (!accusedName) return this.finish("spy", "The vote tied, so the spy slipped away");
        if (accusedName !== spy.name) return this.finish("spy", `The group accused ${accusedName}, but the spy was ${spy.name}`);
        ctx.narrate(`🎯 They got it - ${spy.name} is the spy! One last chance to name the location...`, { tone: "dramatic" });
        return this.spyGuess("caught");
    }

    private async spyGuess(when: "early" | "caught"): Promise<GameOutcome> {
        const { ctx, spy, pack } = this;
        if (when === "early") ctx.narrate(`🎲 ${spy.name} reveals they're the spy and guesses the location!`, { tone: "dramatic" });
        const { GUESS, REASON, TONE: guessTone } = await ctx.decide(spy.id, P.guessSpec(this.locationNames, when));
        ctx.say(spy.id, `I think we're at the ${GUESS}! ${REASON}`, "guess", { tone: guessTone, text: `🎯 ${spy.name} guesses: ${GUESS} - "${REASON}"` });
        const correct = GUESS === pack.location;
        ctx.emit("spyfall.guess", { spyId: spy.id, guess: GUESS, location: pack.location, correct, when }, { visibility: SPECTATORS });

        if (when === "early") {
            return correct
                ? this.finish("spy", `${spy.name} guessed the location`)
                : this.finish("civilians", `${spy.name} guessed ${GUESS}, but it was ${pack.location}`);
        }
        return correct
            ? this.finish("spy", `${spy.name} was caught but named the location`)
            : this.finish("civilians", `${spy.name} was caught and guessed ${GUESS} instead of ${pack.location}`);
    }

    private finish(winner: Team, reason: string): GameOutcome {
        const { ctx, spy, pack } = this;
        ctx.phase("reveal", "The reveal");
        ctx.emit("board.status", { entries: [{ key: "location", label: "Location", value: pack.location }, { key: "spy", label: "Spy", value: spy.name }] });

        const roles: GameOutcome["roles"] = {};
        for (const p of ctx.players) {
            const s = this.secret(p.id);
            const role = s.spy ? "Spy" : s.role;
            const team: Team = s.spy ? "spy" : "civilians";
            roles[p.id] = { role, team };
            ctx.emit("player.revealed", { playerId: p.id, role, team }, { text: `${s.spy ? "🕵️" : "👤"} ${p.name}: ${role}` });
        }
        ctx.narrate(`📍 The location was ${pack.location}. 🕵️ The spy was ${spy.name}.`);

        const winners = ctx.players.filter(p => roles[p.id].team === winner).map(p => p.id);
        ctx.emit("game.ended", { winningTeams: [winner], winners, reason }, {
            text: `🏆 ${winner === "spy" ? "THE SPY WINS" : "CIVILIANS WIN"}! ${reason}.`,
        });
        return { winningTeams: [winner], winners, reason, roles, tags: { location: pack.location } };
    }
}

function findMoments(record: GameRecord): Moment[] {
    const moments: Moment[] = [];
    const name = (id: string) => record.seats.find(s => s.id === id)?.name ?? id;
    for (const e of record.events) {
        if (e.type === "spyfall.guess") {
            const d = e.data as { spyId: string; guess: string; correct: boolean; when: string };
            if (d.when === "caught" && d.correct) moments.push({ seq: e.seq, weight: 35, title: "Caught spy names the location", detail: `${name(d.spyId)} steals the win with "${d.guess}"` });
            else if (d.when === "early") moments.push({ seq: e.seq, weight: d.correct ? 30 : 15, title: d.correct ? "Spy's gamble pays off" : "Spy's gamble backfires", detail: `${name(d.spyId)} guessed ${d.guess}` });
            else moments.push({ seq: e.seq, weight: 10, title: "Spy's last guess misses", detail: `${name(d.spyId)} guessed ${d.guess}` });
        }
        if (e.type === "spyfall.accusation") {
            const d = e.data as { accuserId: string; accusedId: string; spyId: string; convicted: boolean; accusedWasSpy: boolean };
            if (d.convicted && !d.accusedWasSpy) {
                const framed = d.accuserId === d.spyId;
                moments.push({ seq: e.seq, weight: framed ? 35 : 25, title: framed ? "Spy frames an innocent" : "Innocent convicted", detail: `${name(d.accuserId)} got ${name(d.accusedId)} convicted` });
            } else if (!d.convicted && d.accusedWasSpy) {
                moments.push({ seq: e.seq, weight: 25, title: "Spy survives an accusation", detail: `${name(d.accusedId)} talked their way out` });
            } else if (d.convicted) {
                moments.push({ seq: e.seq, weight: 15, title: "Spy caught red-handed", detail: `${name(d.accuserId)} nailed ${name(d.accusedId)}` });
            }
        }
    }
    return moments;
}
