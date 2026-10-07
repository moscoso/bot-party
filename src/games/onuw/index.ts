import {
    ConfigField, GameContext, GameDefinition, GameOutcome, GameRecord, Moment, PlayerId, ReactionFrequency, SPECTATORS, Seat,
    collectReactions, only, reactionFrequencyField, readConfigFields, spokenWith,
} from "../../engine";
import { DeckPreset, buildDeck, describeDeck } from "./deck";
import * as P from "./prompts";
import { NIGHT_ORDER, ROLES, RoleId, Team, roleName } from "./roles";
import { Card, Table, cardLabel, deal, determineWinners, effectiveRole, resolveVotes, swapPlayers, swapWithCenter, teamOf } from "./rules";

export { ROLES, NIGHT_ORDER, type RoleId, type Team } from "./roles";
export { buildDeck, describeDeck, parseCustomDeck, type DeckPreset } from "./deck";
export * from "./rules";

export interface OnuwConfig {
    deck: DeckPreset;
    customDeck: string;
    dayRounds: number;
    /** How long each statement may run: punchy (about 35 words) or full (up to 60, as it used to be) */
    speechLength: P.SpeechLength;
    reactionFrequency: ReactionFrequency;
    /** Resolved deck of players + 3 cards */
    roles: RoleId[];
}

const TEAM_NAMES: Record<Team, string> = { village: "The village", werewolf: "The werewolves", tanner: "The Tanner" };

const configFields = (): ConfigField[] => [
    {
        key: "deck", label: "Deck", type: "select", default: "recommended",
        options: [
            { value: "recommended", label: "Recommended for the player count" },
            { value: "beginner", label: "Beginner (Werewolves, Seer, Robber, Troublemaker, Villagers)" },
            { value: "chaos", label: "Chaos (Doppelgänger and every base role that fits)" },
            { value: "custom", label: "Custom (list the cards below)" },
        ],
        help: "The deck always has players + 3 cards; 3 end up face down in the center.",
    },
    {
        key: "customDeck", label: "Custom deck", type: "text", default: "",
        placeholder: "2x werewolf, seer, robber, troublemaker, drunk, insomniac",
        help: "Only used with the Custom deck. Exactly players + 3 cards.",
    },
    { key: "dayRounds", label: "Discussion rounds", type: "number", default: 3, min: 1, max: 6, help: "Each player speaks once per round before the vote." },
    {
        key: "speechLength", label: "Speech length", type: "select", default: "punchy",
        options: [
            { value: "punchy", label: "Punchy (about 35 words, one sharp point)" },
            { value: "full", label: "Full (up to 60 words)" },
        ],
        help: "How long each player talks per turn. Punchy keeps the day moving; full leaves room for detailed cases.",
    },
    reactionFrequencyField("rare"),
];

export function createOnuw(): GameDefinition<OnuwConfig> {
    return {
        id: "onuw",
        name: "One Night Ultimate Werewolf",
        version: "2026.10.3",
        tagline: "One night. One vote. Your card may have changed while you slept.",
        description: "Every player gets a secret role card and three more go face down in the center. During a single night, roles wake in order to peek at and swap cards. Then the table argues, claims roles, and votes once - and your team is whatever card is in front of you at dawn.",
        rules: [
            "Players + 3 cards; 3 go face down in the center.",
            "One night: Doppelgänger, Werewolves, Minion, Masons, Seer, Robber, Troublemaker, Drunk, Insomniac wake in that order.",
            "Swapped cards change teams - often without the owner knowing.",
            "Day: discuss and claim roles (lying allowed), then everyone votes at once.",
            "Most votes die if anyone gets 2+ votes. Village wins if a werewolf dies; werewolves win if none do; the Tanner wants to die.",
        ],
        minPlayers: 3,
        maxPlayers: 10,
        minutes: [3, 7],
        tags: ["hidden role", "card swapping", "single vote", "teams"],
        configFields,
        presets: () => [
            { id: "first-game", name: "First game", description: "Beginner deck, 2 discussion rounds", config: { deck: "beginner", dayRounds: 2 } },
            { id: "classic", name: "Classic", description: "Recommended deck, 3 discussion rounds", config: { deck: "recommended", dayRounds: 3 } },
            { id: "chaos", name: "Chaos", description: "Doppelgänger and friends, lively reactions", config: { deck: "chaos", dayRounds: 3, reactionFrequency: "sometimes" } },
        ],
        parseConfig(raw, playerCount) {
            const base = readConfigFields(configFields(), raw) as Omit<OnuwConfig, "roles">;
            return { ...base, roles: buildDeck(base.deck, playerCount, base.customDeck) };
        },
        run: ctx => new OnuwGame(ctx).play(),
        findMoments,
    };
}

class OnuwGame {
    private readonly table: Table;
    private readonly dealt = new Map<PlayerId, RoleId>();
    /** What each player believes their current card is ("unknown" after the Drunk swap) */
    private readonly believed = new Map<PlayerId, RoleId | "unknown">();
    private readonly knowledge = new Map<PlayerId, string[]>();
    private readonly claims = new Map<PlayerId, string>();
    private doppelCopy?: RoleId;
    private wolfWakers: PlayerId[] = [];

    constructor(private readonly ctx: GameContext<OnuwConfig>) {
        this.table = deal(ctx.config.roles, ctx.players.map(p => p.id), ctx.rng);
        for (const [id, card] of this.table.seats) {
            this.dealt.set(id, card.role);
            this.believed.set(id, card.role);
            this.knowledge.set(id, [`You were dealt the ${roleName(card.role)}.`]);
        }
    }

    private get deck(): RoleId[] {
        return this.ctx.config.roles;
    }

    private name(id: PlayerId): string {
        return this.ctx.name(id);
    }

    private byName(name: string): Seat {
        const seat = this.ctx.players.find(p => p.name === name);
        if (!seat) throw new Error(`Unknown player "${name}"`);
        return seat;
    }

    private others(id: PlayerId): string[] {
        return this.ctx.players.filter(p => p.id !== id).map(p => p.name);
    }

    /** Players who were dealt this role (or the Doppelgänger who copied it) wake for it */
    private wakers(role: RoleId): PlayerId[] {
        return this.ctx.players
            .map(p => p.id)
            .filter(id => this.dealt.get(id) === role || (this.dealt.get(id) === "doppelganger" && this.doppelCopy === role));
    }

    private holder(role: RoleId): PlayerId | undefined {
        return this.ctx.players.find(p => this.dealt.get(p.id) === role)?.id;
    }

    /** Private night info: shown to that player (and spectators) and remembered for the day */
    private tell(playerId: PlayerId, youText: string, emoji: string): void {
        this.knowledge.get(playerId)!.push(youText);
        this.ctx.emit("onuw.info", { playerId, text: youText }, {
            visibility: only(playerId),
            text: `${emoji} (${this.name(playerId)} only) ${youText}`,
        });
    }

    /** What really happened, for spectators */
    private spectate(text: string): void {
        this.ctx.emit("onuw.night", { text }, { visibility: SPECTATORS, text });
    }

    private updateSpectatorBoard(): void {
        const { ctx, table } = this;
        for (const [id, card] of table.seats) {
            const dealt = this.dealt.get(id)!;
            const label = `${ROLES[effectiveRole(card)].emoji} ${cardLabel(card)}${card.role !== dealt ? ` (dealt ${roleName(dealt)})` : ""}`;
            ctx.emit("player.status", { playerId: id, label }, { visibility: SPECTATORS });
        }
        ctx.emit("board.status", {
            entries: [{ key: "center", label: "Center", value: table.center.map(cardLabel).join(" · ") }],
        }, { visibility: SPECTATORS });
    }

    async play(): Promise<GameOutcome> {
        const { ctx } = this;
        const seating = ctx.players.map(p => p.name);
        await ctx.brief(Object.fromEntries(ctx.players.map(p => {
            const dealt = this.dealt.get(p.id)!;
            return [p.id, {
                prompt: P.systemPrompt({ name: p.name, seating, deck: this.deck, dealt, dayRounds: ctx.config.dayRounds }),
                summary: `${ROLES[dealt].emoji} You were dealt the ${roleName(dealt)}`,
            }];
        })));

        ctx.emit("board.status", { entries: [{ key: "center", label: "Center", value: "3 face down" }, { key: "deck", label: "Deck", value: describeDeck(this.deck) }] });
        this.updateSpectatorBoard();

        await this.night();
        await this.day();
        return this.voteAndReveal();
    }

    // ------------------------------------------------------------- night

    private async night(): Promise<void> {
        const { ctx } = this;
        ctx.phase("night", "Night");
        ctx.narrate("🌙 Everyone, close your eyes.", { tone: "night" });
        const inDeck = new Set(this.deck);

        for (const role of NIGHT_ORDER) {
            if (!inDeck.has(role)) continue;
            // Every role in the deck is called, even if its card is in the center, so the calls give nothing away
            const caller = role === "werewolf" ? "Werewolves" : role === "mason" ? "Masons" : roleName(role);
            ctx.narrate(`${ROLES[role].emoji} ${caller}, wake up...`, { tone: "night" });
            await this.wake(role);
        }
        if (inDeck.has("doppelganger") && inDeck.has("insomniac")) {
            ctx.narrate("🎭 Doppelgänger, if you became the Insomniac, wake up...", { tone: "night" });
            const doppel = this.holder("doppelganger");
            if (doppel && this.doppelCopy === "insomniac") this.insomniacLook(doppel);
        }
        ctx.narrate("☀️ Everyone, wake up!", { tone: "night" });
    }

    private async wake(role: RoleId): Promise<void> {
        const { ctx, table } = this;
        switch (role) {
            case "doppelganger": {
                const doppel = this.holder("doppelganger");
                if (!doppel) return;
                const { TARGET } = await ctx.decide(doppel, P.doppelgangerSpec(this.others(doppel)));
                const target = this.byName(TARGET).id;
                const copied = effectiveRole(table.seats.get(target)!);
                table.seats.get(doppel)!.copied = copied;
                this.doppelCopy = copied;
                this.believed.set(doppel, copied);
                this.tell(doppel, `You looked at ${TARGET}'s card: ${roleName(copied)}. You are now the ${roleName(copied)} (team: ${teamOf(copied)}).`, "🎭");
                this.spectate(`🎭 Doppelgänger ${this.name(doppel)} copies ${TARGET}'s ${roleName(copied)}`);
                if (copied === "seer" || copied === "robber" || copied === "troublemaker" || copied === "drunk") {
                    await this.act(copied, doppel, true);
                }
                this.updateSpectatorBoard();
                return;
            }
            case "werewolf": {
                const wolves = this.wakers("werewolf");
                this.wolfWakers = wolves;
                if (wolves.length > 1) {
                    for (const w of wolves) {
                        const pack = wolves.filter(x => x !== w).map(x => this.name(x)).join(" and ");
                        this.tell(w, `You opened your eyes with the other werewolf: ${pack}.`, "🐺");
                    }
                    this.spectate(`🐺 The werewolves ${wolves.map(w => this.name(w)).join(" and ")} see each other`);
                } else if (wolves.length === 1) {
                    const wolf = wolves[0];
                    this.tell(wolf, "You're the only werewolf awake - the other Werewolf card is in the center (or doesn't exist).", "🐺");
                    const { CARD } = await ctx.decide(wolf, P.loneWolfSpec());
                    if (CARD !== P.SKIP) {
                        const slot = Number(CARD.slice(-1)) - 1;
                        this.tell(wolf, `You looked at center card ${slot + 1}: ${cardLabel(table.center[slot])}.`, "🐺");
                        this.spectate(`🐺 Lone werewolf ${this.name(wolf)} peeks at center card ${slot + 1}: ${cardLabel(table.center[slot])}`);
                    } else {
                        this.spectate(`🐺 Lone werewolf ${this.name(wolf)} doesn't peek`);
                    }
                } else {
                    this.spectate("🐺 No player woke up as a werewolf");
                }
                return;
            }
            case "minion": {
                for (const minion of this.wakers("minion")) {
                    const wolves = this.wolfWakers.map(w => this.name(w));
                    this.tell(minion, wolves.length
                        ? `The werewolves are: ${wolves.join(" and ")}. They don't know you're the Minion.`
                        : "No players woke up as werewolves - the Werewolf cards are in the center.", "😈");
                    this.spectate(`😈 Minion ${this.name(minion)} sees the werewolves${wolves.length ? `: ${wolves.join(", ")}` : " (none)"}`);
                }
                return;
            }
            case "mason": {
                const masons = this.wakers("mason");
                for (const m of masons) {
                    const others = masons.filter(x => x !== m).map(x => this.name(x));
                    this.tell(m, others.length ? `You opened your eyes with the other Mason: ${others.join(" and ")}.` : "You're the only Mason awake - the other Mason card is in the center.", "🧱");
                }
                if (masons.length) this.spectate(`🧱 Masons awake: ${masons.map(m => this.name(m)).join(", ")}`);
                return;
            }
            case "seer": case "robber": case "troublemaker": case "drunk": {
                const actor = this.holder(role);
                if (actor) await this.act(role, actor, false);
                this.updateSpectatorBoard();
                return;
            }
            case "insomniac": {
                const insomniac = this.holder("insomniac");
                if (insomniac) this.insomniacLook(insomniac);
                return;
            }
        }
    }

    private async act(role: "seer" | "robber" | "troublemaker" | "drunk", actor: PlayerId, doppel: boolean): Promise<void> {
        const { ctx, table } = this;
        const who = `${doppel ? "Doppel-" : ""}${roleName(role)} ${this.name(actor)}`;
        switch (role) {
            case "seer": {
                const { LOOK } = await ctx.decide(actor, P.seerSpec(this.others(actor), doppel));
                if (LOOK.startsWith("center")) {
                    const [a, b] = LOOK.replace("center ", "").split("+").map(n => Number(n) - 1);
                    const text = `Center card ${a + 1} is ${cardLabel(table.center[a])} and center card ${b + 1} is ${cardLabel(table.center[b])}.`;
                    this.tell(actor, `You looked at two center cards. ${text}`, "🔮");
                    this.spectate(`🔮 ${who} looks at center cards ${a + 1} and ${b + 1}`);
                } else {
                    const target = this.byName(LOOK).id;
                    const seen = cardLabel(table.seats.get(target)!);
                    this.tell(actor, `You looked at ${LOOK}'s card: ${seen}.`, "🔮");
                    this.spectate(`🔮 ${who} looks at ${LOOK}'s card: ${seen}`);
                }
                return;
            }
            case "robber": {
                const { TARGET } = await ctx.decide(actor, P.robberSpec(this.others(actor), doppel));
                if (TARGET === P.SKIP) {
                    this.tell(actor, "You decided not to rob anyone and kept your card.", "🦹");
                    this.spectate(`🦹 ${who} doesn't rob anyone`);
                    return;
                }
                const target = this.byName(TARGET).id;
                swapPlayers(table, actor, target);
                const card = table.seats.get(actor)!;
                const now = effectiveRole(card);
                this.believed.set(actor, now);
                this.tell(actor, `You swapped cards with ${TARGET} and looked at your new card: ${cardLabel(card)}. You are now the ${roleName(now)} - team: ${teamOf(now)}. ${TARGET} now has your old card and doesn't know it.`, "🦹");
                this.spectate(`🦹 ${who} steals ${TARGET}'s ${cardLabel(card)}`);
                return;
            }
            case "troublemaker": {
                const { FIRST, SECOND } = await ctx.decide(actor, P.troublemakerSpec(this.others(actor), doppel));
                if (FIRST === "nobody") {
                    this.tell(actor, "You decided not to swap anyone's cards.", "🃏");
                    this.spectate(`🃏 ${who} doesn't swap anyone`);
                    return;
                }
                const a = this.byName(FIRST).id, b = this.byName(SECOND).id;
                const [cardA, cardB] = [cardLabel(table.seats.get(a)!), cardLabel(table.seats.get(b)!)];
                swapPlayers(table, a, b);
                this.tell(actor, `You swapped ${FIRST}'s and ${SECOND}'s cards (without looking). Neither of them knows.`, "🃏");
                this.spectate(`🃏 ${who} swaps ${FIRST}'s ${cardA} with ${SECOND}'s ${cardB}`);
                return;
            }
            case "drunk": {
                const { CARD } = await ctx.decide(actor, P.drunkSpec(doppel));
                const slot = Number(CARD.slice(-1)) - 1;
                const taken = cardLabel(table.center[slot]);
                swapWithCenter(table, actor, slot);
                this.believed.set(actor, "unknown");
                this.tell(actor, `You swapped your card with center card ${slot + 1} without looking. You don't know what you are now.`, "🍺");
                this.spectate(`🍺 ${who} takes center card ${slot + 1} (${taken})`);
                return;
            }
        }
    }

    private insomniacLook(player: PlayerId): void {
        const now = effectiveRole(this.table.seats.get(player)!);
        this.believed.set(player, now);
        const changed = cardLabel(this.table.seats.get(player)!);
        this.tell(player, now === "insomniac"
            ? "At the end of the night you checked your card: still the Insomniac."
            : `At the end of the night you checked your card: it's now the ${changed}! Team: ${teamOf(now)}.`, "😴");
        this.spectate(`😴 ${this.name(player)} checks their card: ${changed}`);
    }

    // ------------------------------------------------------------- day

    private dayContext(id: PlayerId): P.DayContext {
        const believed = this.believed.get(id)!;
        return {
            knowledge: this.knowledge.get(id)!,
            claims: new Map([...this.claims].map(([p, role]) => [this.name(p), role])),
            deck: this.deck,
            believedTeam: believed === "unknown" ? "unknown" : teamOf(believed),
        };
    }

    private async day(): Promise<void> {
        const { ctx } = this;
        const rounds = ctx.config.dayRounds;
        const start = ctx.rng.int(ctx.players.length);
        const order = [...ctx.players.slice(start), ...ctx.players.slice(0, start)];
        ctx.phase("day", "Day");
        ctx.narrate(`☀️ The village wakes up. ${rounds} round${rounds === 1 ? "" : "s"} of discussion, then everyone votes at once. ${order[0].name} speaks first.`);

        for (let round = 1; round <= rounds; round++) {
            ctx.phase("discussion", `Discussion - round ${round}`, { round, totalRounds: rounds });
            for (const p of order) {
                const v = await ctx.decide(p.id, P.statementSpec(round, rounds, this.dayContext(p.id), { length: ctx.config.speechLength, others: this.others(p.id) }));
                const claim = v.CLAIM !== "no claim" ? v.CLAIM : undefined;
                if (claim) {
                    this.claims.set(p.id, claim);
                    ctx.emit("onuw.claim", { playerId: p.id, role: claim, round });
                }
                // Who the statement is aimed at, so stages and cameras can turn to them
                const to = v.TALKING_TO && v.TALKING_TO !== P.EVERYONE ? this.byName(v.TALKING_TO).id : undefined;
                ctx.say(p.id, v.STATEMENT, "statement", {
                    to,
                    ...spokenWith(v),
                    label: claim ? `claims ${claim}` : undefined,
                    text: `🗣️ ${p.name}${claim ? ` [claims ${claim}]` : ""}: "${v.STATEMENT}"`,
                });
                await collectReactions(ctx, { authorId: p.id, content: v.STATEMENT, what: "statement", frequency: ctx.config.reactionFrequency });
            }
        }
    }

    // ------------------------------------------------------------- vote and reveal

    private voteResults(votes: Map<PlayerId, PlayerId>, finalRoles: Map<PlayerId, RoleId>) {
        const result = resolveVotes(votes, finalRoles);
        const ranked = Object.values(result.counts).sort((a, b) => b - a);
        return { ...result, margin: (ranked[0] ?? 0) - (ranked[1] ?? 0) };
    }

    private async voteAndReveal(): Promise<GameOutcome> {
        const { ctx, table } = this;
        ctx.phase("vote", "The vote");
        ctx.narrate("🗳️ 3... 2... 1... everyone points at once!", { tone: "dramatic" });
        const ballots = await ctx.decideAll(ctx.players.map(p => [p.id, P.voteSpec(this.others(p.id), this.dayContext(p.id))]));

        const votes = new Map<PlayerId, PlayerId>();
        for (const [voterId, v] of ballots) {
            const target = this.byName(v.VOTE).id;
            votes.set(voterId, target);
            ctx.emit("vote.cast", { ballot: "final", voterId, choice: v.VOTE, reason: v.REASON, ...spokenWith(v) }, { text: `🗳️ ${this.name(voterId)} → ${v.VOTE}: "${v.REASON}"` });
        }

        const finalRoles = new Map([...table.seats].map(([id, card]) => [id, effectiveRole(card)]));
        const { counts, dead, hunterShots, margin } = this.voteResults(votes, finalRoles);
        const namedCounts = Object.fromEntries(Object.entries(counts).map(([id, n]) => [this.name(id), n]));
        const voteDeaths = dead.filter(d => !hunterShots.some(s => s.target === d));
        ctx.emit("vote.tallied", {
            ballot: "final", title: "Who dies?", counts: namedCounts, margin,
            outcome: voteDeaths.length ? `${voteDeaths.map(d => this.name(d)).join(" and ")} ${voteDeaths.length > 1 ? "die" : "dies"}` : "Nobody dies",
        }, { text: `📊 ${Object.entries(namedCounts).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n}: ${c}`).join(", ")}` });

        if (dead.length === 0) {
            ctx.narrate("😮 Nobody got more than one vote - nobody dies!", { tone: "dramatic" });
        } else {
            ctx.narrate(`💀 ${voteDeaths.map(d => this.name(d)).join(" and ")} ${voteDeaths.length > 1 ? "are" : "is"} voted out!`, { tone: "dramatic" });
            for (const shot of hunterShots) {
                ctx.narrate(`🏹 ${this.name(shot.hunter)} was the Hunter - and takes ${this.name(shot.target)} down with them!`, { tone: "dramatic" });
            }
        }

        ctx.phase("reveal", "Cards up");
        const roles: GameOutcome["roles"] = {};
        for (const p of ctx.players) {
            const card = table.seats.get(p.id)!;
            const final = effectiveRole(card);
            const dealt = this.dealt.get(p.id)!;
            const changed = card.role !== dealt;
            roles[p.id] = { role: cardLabel(card), team: teamOf(final), ...(changed ? { startRole: roleName(dealt) } : {}) };
            ctx.emit("player.revealed", {
                playerId: p.id, role: cardLabel(card), team: teamOf(final), detail: changed ? `dealt ${roleName(dealt)}` : undefined,
            }, { text: `${ROLES[final].emoji} ${p.name}: ${cardLabel(card)}${changed ? ` (was dealt ${roleName(dealt)})` : ""}${dead.includes(p.id) ? " 💀" : ""}` });
        }
        ctx.emit("board.status", { entries: [{ key: "center", label: "Center", value: table.center.map(cardLabel).join(" · ") }] });
        ctx.narrate(`🃏 The center cards were: ${table.center.map(cardLabel).join(", ")}.`);

        const ids = ctx.players.map(p => p.id);
        const win = determineWinners(ids, finalRoles, new Set(dead));
        const wolvesInPlay = ids.filter(id => finalRoles.get(id) === "werewolf").length;
        ctx.emit("onuw.result", {
            dealt: Object.fromEntries(this.dealt),
            final: Object.fromEntries(finalRoles),
            dead,
            hunterShots,
            claims: Object.fromEntries(this.claims),
            votes: Object.fromEntries(votes),
            wolvesInPlay,
            winningTeams: win.winningTeams,
        }, { visibility: SPECTATORS });

        const headline = win.winningTeams.length
            ? `🏆 ${win.winningTeams.map(t => TEAM_NAMES[t]).join(" and ")} ${win.winningTeams.length === 1 && win.winningTeams[0] !== "werewolf" ? "wins" : "win"}!`
            : "🏳️ Nobody wins!";
        ctx.emit("game.ended", { winningTeams: win.winningTeams, winners: win.winners, reason: win.reason }, { text: `${headline} ${win.reason}.` });

        return {
            winningTeams: win.winningTeams,
            winners: win.winners,
            reason: win.reason,
            roles,
            tags: { deck: describeDeck(this.deck), wolvesInPlay: String(wolvesInPlay) },
        };
    }
}

interface ResultData {
    dealt: Record<PlayerId, RoleId>;
    final: Record<PlayerId, RoleId>;
    dead: PlayerId[];
    hunterShots: Array<{ hunter: PlayerId; target: PlayerId }>;
    claims: Record<PlayerId, string>;
    wolvesInPlay: number;
    winningTeams: Team[];
}

function findMoments(record: GameRecord): Moment[] {
    const result = record.events.find(e => e.type === "onuw.result");
    if (!result) return [];
    const d = result.data as ResultData;
    const name = (id: string) => record.seats.find(s => s.id === id)?.name ?? id;
    const moments: Moment[] = [];
    const add = (weight: number, title: string, detail?: string) => moments.push({ seq: result.seq, weight, title, detail });

    if (d.winningTeams.includes("tanner")) add(35, "The Tanner gets their wish", `${d.dead.filter(id => d.final[id] === "tanner").map(name).join(", ")} talked their way into dying`);
    if (d.wolvesInPlay === 0) add(15, "No werewolves at the table", "Every Werewolf card ended up in the center");
    const caught = d.dead.filter(id => d.final[id] === "werewolf");
    if (caught.length) add(10, "Werewolf caught", `${caught.map(name).join(" and ")} couldn't talk their way out`);

    // Two players opening with the same one-of-a-kind role: somebody is lying
    const firstClaims = new Map<string, { role: string; seq: number }>();
    for (const e of record.events) {
        if (e.type === "onuw.claim" && !firstClaims.has(e.data.playerId)) firstClaims.set(e.data.playerId, { role: e.data.role, seq: e.seq });
    }
    const byRole = new Map<string, string[]>();
    for (const [id, claim] of firstClaims) byRole.set(claim.role, [...(byRole.get(claim.role) ?? []), id]);
    for (const [role, ids] of byRole) {
        // Werewolf, Mason and Villager can legitimately have several holders
        if (["Werewolf", "Mason", "Villager"].includes(role)) continue;
        if (ids.length > 1) {
            const seq = Math.max(...ids.map(id => firstClaims.get(id)!.seq));
            moments.push({ seq, weight: 15, title: "Contested claim", detail: `${ids.map(name).join(" and ")} both claimed ${role}` });
        }
    }
    if (d.dead.length === 0 && d.wolvesInPlay > 0) add(10, "Nobody dies", "The vote scattered and the werewolves walk free");
    for (const shot of d.hunterShots) add(20, "Hunter's revenge", `${name(shot.hunter)} took ${name(shot.target)} down with them`);

    for (const [id, final] of Object.entries(d.final)) {
        const claim = d.claims[id];
        if (final === "werewolf" && d.winningTeams.includes("werewolf") && claim && claim !== "Werewolf") {
            add(25, "Bluff pays off", `${name(id)} claimed ${claim} and survived as a Werewolf`);
        }
    }
    const switched = Object.entries(d.final)
        .filter(([id, final]) => teamOf(final) !== teamOf(d.dealt[id] === "doppelganger" ? final : d.dealt[id]))
        .slice(0, 2);
    for (const [id, final] of switched) add(12, "Switched sides in the night", `${name(id)} was dealt ${roleName(d.dealt[id])} but woke up as ${roleName(final)}`);
    return moments;
}

export type { Card, Table };
