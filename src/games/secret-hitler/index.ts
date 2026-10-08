import {
    ConfigField, GameContext, GameDefinition, GameOutcome, GameRecord, Moment, PUBLIC, PlayerId, ReactionFrequency, SPECTATORS, Visibility,
    collectReactions, only, reactionFrequencyField, readConfigFields, spokenWith,
} from "../../engine";
import * as P from "./prompts";
import {
    CHAOS, FASCIST_WIN, HITLER_ZONE, LIBERAL_WIN, POLICY_EMOJI, POLICY_NAME, POWER_EMOJI, POWER_NAME, PolicyDeck, Policy, Power,
    ROLE_EMOJI, ROLE_NAME, Role, TEAM_NAME, Team, VETO_ZONE, claimsConflict, dealRoles, electionPasses, eligibleChancellors, fascistTrack,
    hitlerKnowsFascists, policyCode, policyWinner, powerFor, roleCounts, teamOf, without,
} from "./rules";

export * from "./rules";

export interface SecretHitlerConfig {
    reactionFrequency: ReactionFrequency;
}

const configFields = (): ConfigField[] => [reactionFrequencyField("rare")];

/** How the game ended, for the outcome and the highlights */
interface Ending {
    winner: Team;
    how: "policies" | "hitler-elected" | "hitler-executed";
    reason: string;
}

export function createSecretHitler(): GameDefinition<SecretHitlerConfig> {
    return {
        id: "secret-hitler",
        name: "Secret Hitler",
        version: "2026.10.1",
        tagline: "Liberals against a hidden cabal of Fascists - and nobody knows who Hitler is.",
        description: "Each round a President nominates a Chancellor and the table votes on the government. In secret, the President and Chancellor pass laws from a deck stacked with Fascist policies - then tell everyone what they saw, truthfully or not. Fascist policies hand the President powers: investigations, special elections, executions. Based on Secret Hitler by Goat, Wolf & Cabbage (CC BY-NC-SA 4.0).",
        rules: [
            "5-10 players: a Liberal majority against Fascists plus Hitler. The Fascists know each other and who Hitler is.",
            "The President nominates a Chancellor; everyone votes Ja! or Nein. Three failed elections in a row enact the top policy.",
            "The President draws 3 policies and discards 1; the Chancellor enacts 1 of the other 2. Then both say what they saw - lying allowed.",
            "Fascist policies give the President powers: investigate a player, pick the next President, peek at the deck, or execute someone.",
            "Liberals win with 5 Liberal policies or by executing Hitler. Fascists win with 6 Fascist policies, or by electing Hitler Chancellor after 3.",
        ],
        minPlayers: 5,
        maxPlayers: 10,
        minutes: [4, 12],
        tags: ["hidden role", "teams", "voting", "bluffing"],
        configFields,
        presets: () => [
            { id: "small", name: "Small table", description: "5 players: Hitler knows the Fascist", players: 5, config: { reactionFrequency: "rare" } },
            { id: "classic", name: "Classic", description: "7 players with investigations and a special election", players: 7, config: { reactionFrequency: "rare" } },
            { id: "lively", name: "Lively", description: "7 players who react to everything", players: 7, config: { reactionFrequency: "sometimes" } },
        ],
        parseConfig(raw, playerCount) {
            roleCounts(playerCount);
            return readConfigFields(configFields(), raw) as unknown as SecretHitlerConfig;
        },
        run: ctx => new SecretHitlerGame(ctx).play(),
        findMoments,
    };
}

class SecretHitlerGame {
    private readonly ids: PlayerId[];
    private readonly roles: Map<PlayerId, Role>;
    private readonly deck: PolicyDeck;
    private readonly dead = new Set<PlayerId>();
    private readonly investigated = new Set<PlayerId>();
    private readonly notHitler = new Set<PlayerId>();
    /** What each player knows privately, repeated in every prompt */
    private readonly knowledge = new Map<PlayerId, string[]>();
    /** The public record of every round, repeated in every prompt */
    private readonly history: string[] = [];
    /** Last label shown under each seat, per visibility, so only changes are sent */
    private readonly shown = new Map<string, string>();
    private liberal = 0;
    private fascist = 0;
    private tracker = 0;
    private round = 0;
    /** Seat index of the next Presidential candidate in the normal rotation */
    private next: number;
    /** Candidate picked by a Special Election, for the next round only */
    private special?: PlayerId;
    /** The last elected government, for term limits (forgotten after chaos) */
    private lastElected?: { president: PlayerId; chancellor: PlayerId };
    private government: { president?: PlayerId; chancellor?: PlayerId; nominee?: PlayerId } = {};

    constructor(private readonly ctx: GameContext<SecretHitlerConfig>) {
        this.ids = ctx.players.map(p => p.id);
        this.roles = dealRoles(this.ids, ctx.rng);
        this.deck = new PolicyDeck(ctx.rng);
        this.next = ctx.rng.int(this.ids.length);
    }

    private name(id: PlayerId): string {
        return this.ctx.name(id);
    }

    private names(ids: Iterable<PlayerId>): string[] {
        return [...ids].map(id => this.name(id));
    }

    private byName(name: string): PlayerId {
        const seat = this.ctx.players.find(p => p.name === name);
        if (!seat) throw new Error(`Unknown player "${name}"`);
        return seat.id;
    }

    private role(id: PlayerId): Role {
        return this.roles.get(id)!;
    }

    private alive(): PlayerId[] {
        return this.ids.filter(id => !this.dead.has(id));
    }

    /** Private information: shown to that player (and spectators) and remembered in their prompts */
    private tell(playerId: PlayerId, text: string, emoji: string): void {
        this.knowledge.get(playerId)!.push(text);
        this.ctx.emit("secret-hitler.info", { playerId, text }, { visibility: only(playerId), text: `${emoji} (${this.name(playerId)} only) ${text}` });
    }

    /** The table as one player sees it: public state, the record of every round, and what they know privately */
    private situation(viewer: PlayerId): string {
        const n = this.ids.length;
        const nextPower = powerFor(n, this.fascist + 1);
        const dead = this.names(this.dead);
        return [
            `GAME STATE (round ${this.round}):`,
            `- Policies enacted: Liberal ${this.liberal}/${LIBERAL_WIN}, Fascist ${this.fascist}/${FASCIST_WIN}. Election tracker: ${this.tracker}/${CHAOS}. Deck: ${this.deck.size} policies left.`,
            `- The next Fascist policy ${this.fascist + 1 >= FASCIST_WIN ? "wins the game for the Fascists" : nextPower ? `gives the President ${POWER_NAME[nextPower]}` : "gives no power"}.`,
            this.fascist >= HITLER_ZONE ? "- ⚠️ 3+ Fascist policies are down: if Hitler is elected Chancellor, the Fascists win." : "",
            this.fascist >= VETO_ZONE ? "- Veto power is unlocked." : "",
            `- Players alive: ${this.names(this.alive()).join(", ")}${dead.length ? ` (executed, and not Hitler: ${dead.join(", ")})` : ""}.`,
            this.notHitler.size ? `- Confirmed not Hitler: ${this.names(this.notHitler).join(", ")}.` : "",
            "WHAT HAS HAPPENED:",
            ...(this.history.length ? this.history.map(h => `- ${h}`) : ["- Nothing yet: this is the first round."]),
            "WHAT YOU KNOW PRIVATELY:",
            ...this.knowledge.get(viewer)!.map(k => `- ${k}`),
        ].filter(Boolean).join("\n");
    }

    // ------------------------------------------------------------- the board

    private updateBoard(): void {
        const track = fascistTrack(this.ids.length);
        const fascistSlots = Array.from({ length: FASCIST_WIN }, (_, i) => {
            if (i < this.fascist) return POLICY_EMOJI.fascist;
            if (i === FASCIST_WIN - 1) return "🏁";
            const power = track[i];
            return power ? POWER_EMOJI[power] : "⬜";
        }).join("");
        const { president, chancellor, nominee } = this.government;
        this.ctx.emit("board.status", {
            entries: [
                { key: "liberal", label: "🕊️ Liberal", value: POLICY_EMOJI.liberal.repeat(this.liberal) + "⬜".repeat(LIBERAL_WIN - this.liberal) },
                { key: "fascist", label: "🐍 Fascist", value: fascistSlots },
                { key: "tracker", label: "Election tracker", value: "●".repeat(this.tracker) + "○".repeat(CHAOS - this.tracker) },
                { key: "president", label: "🎩 President", value: president ? this.name(president) : "-" },
                { key: "chancellor", label: "⚖️ Chancellor", value: chancellor ? this.name(chancellor) : nominee ? `${this.name(nominee)}?` : "-" },
                { key: "deck", label: "Deck", value: `${this.deck.size} left` },
            ],
        });
    }

    /**
     * The label under each seat: the office (or "executed") for everyone, and for all-seeing viewers the secret role
     * as well. The public version goes first, so viewers who see both keep the fuller one.
     */
    private updateSeats(): void {
        const { president, chancellor, nominee } = this.government;
        for (const id of this.ids) {
            const office = this.dead.has(id) ? "⚰️ Executed"
                : president === id ? "🎩 President"
                    : chancellor === id ? "⚖️ Chancellor"
                        : nominee === id ? "⚖️ Nominee" : "";
            const role = this.role(id);
            this.seatLabel(id, office, PUBLIC);
            this.seatLabel(id, `${ROLE_EMOJI[role]} ${ROLE_NAME[role]}${office ? ` · ${office}` : ""}`, SPECTATORS, teamOf(role));
        }
    }

    private seatLabel(playerId: PlayerId, label: string, visibility: Visibility, team?: Team): void {
        const key = `${visibility.scope}:${playerId}`;
        if ((this.shown.get(key) ?? "") === label) return;
        this.shown.set(key, label);
        this.ctx.emit("player.status", { playerId, label, ...(team ? { team } : {}) }, { visibility });
    }

    private refresh(): void {
        this.updateBoard();
        this.updateSeats();
    }

    // ------------------------------------------------------------- setup

    async play(): Promise<GameOutcome> {
        const { ctx } = this;
        const n = this.ids.length;
        const fascists = this.ids.filter(id => this.role(id) === "fascist");
        const hitler = this.ids.find(id => this.role(id) === "hitler")!;
        const hitlerKnows = hitlerKnowsFascists(n);
        const seating = ctx.players.map(p => p.name);

        await ctx.brief(Object.fromEntries(ctx.players.map(p => {
            const role = this.role(p.id);
            return [p.id, {
                prompt: P.systemPrompt({
                    name: p.name, seating, role, hitlerKnows, hitler: this.name(hitler),
                    fascists: role === "liberal" || (role === "hitler" && !hitlerKnows) ? [] : this.names(fascists.filter(f => f !== p.id)),
                }),
                summary: `${ROLE_EMOJI[role]} ${role === "hitler" ? "You are Hitler" : `You are a ${ROLE_NAME[role]}`}`,
            }];
        })));

        for (const id of this.ids) {
            const role = this.role(id);
            this.knowledge.set(id, [role === "hitler" ? "You are Hitler." : `You are a ${ROLE_NAME[role]}.`]);
        }

        const { liberals } = roleCounts(n);
        ctx.narrate(`🎭 ${n} players: ${liberals} Liberals, ${fascists.length} Fascist${fascists.length > 1 ? "s" : ""} and Hitler. Nobody knows who is who - except the Fascists.`);
        ctx.phase("night", "Night");
        ctx.narrate(hitlerKnows
            ? "🌙 Everyone, close your eyes. Fascists and Hitler, open your eyes and see each other..."
            : "🌙 Everyone, close your eyes. Fascists, open your eyes and see each other. Hitler, keep your eyes closed and raise your thumb...", { tone: "night" });
        for (const f of fascists) {
            const others = this.names(fascists.filter(x => x !== f));
            this.tell(f, `${others.length ? `Your fellow Fascist${others.length > 1 ? "s" : ""}: ${others.join(" and ")}. ` : ""}Hitler is ${this.name(hitler)}.`, "🐍");
        }
        this.tell(hitler, hitlerKnows
            ? `The Fascist${fascists.length > 1 ? "s are" : " is"} ${this.names(fascists).join(" and ")}.`
            : "The Fascists know you're Hitler, but you don't know who they are.", "💀");
        ctx.narrate("☀️ Everyone, open your eyes.", { tone: "night" });
        this.refresh();

        for (;;) {
            const ending = await this.playRound();
            if (ending) return this.finish(ending);
        }
    }

    // ------------------------------------------------------------- a round

    /** The next Presidential candidate: a Special Election's pick, else the next living player in seat order */
    private takePresidency(): PlayerId {
        if (this.special) {
            const candidate = this.special;
            this.special = undefined;
            return candidate;
        }
        for (let i = 0; i < this.ids.length; i++) {
            const index = (this.next + i) % this.ids.length;
            if (this.dead.has(this.ids[index])) continue;
            this.next = (index + 1) % this.ids.length;
            return this.ids[index];
        }
        throw new Error("Nobody is left to be President");
    }

    private async playRound(): Promise<Ending | null> {
        const { ctx } = this;
        this.round++;
        // Every three rounds enact a policy at the latest, so a game always ends; this only guards against a bug
        if (this.round > 60) throw new Error("The game ran too long");
        const president = this.takePresidency();
        this.government = { president };
        ctx.phase("election", `Round ${this.round}: ${this.name(president)} for President`, { round: this.round });
        this.refresh();

        const eligible = eligibleChancellors(president, this.alive(), this.lastElected);
        const nomination = await ctx.decide(president, P.nominateSpec(this.situation(president), this.names(eligible)));
        const chancellor = this.byName(nomination.CHANCELLOR);
        const [pName, cName] = [this.name(president), this.name(chancellor)];
        this.government.nominee = chancellor;
        this.refresh();
        ctx.say(president, nomination.SPEECH, "statement", {
            to: chancellor, ...spokenWith(nomination), label: `nominates ${cName}`,
            text: `🎩 ${pName} nominates ${cName} for Chancellor: "${nomination.SPEECH}"`,
        });
        await collectReactions(ctx, {
            authorId: president, content: nomination.SPEECH, what: `as they nominated ${cName} for Chancellor`,
            frequency: ctx.config.reactionFrequency, exclude: [...this.dead],
        });

        // Everyone alive votes at once
        const voters = this.alive();
        const ballots = await ctx.decideAll(voters.map(id => [id, P.voteSpec(this.situation(id), {
            president: pName, chancellor: cName, hitlerZone: this.fascist >= HITLER_ZONE, lastChance: this.tracker === CHAOS - 1,
        })]));
        const ballot = `election-${this.round}`;
        const ja: PlayerId[] = [], nein: PlayerId[] = [];
        for (const [voterId, v] of ballots) {
            (v.VOTE === P.JA ? ja : nein).push(voterId);
            const reason = v.REASON?.trim();
            ctx.emit("vote.cast", { ballot, voterId, choice: v.VOTE, ...(reason ? { reason } : {}), ...spokenWith(v) }, {
                text: `🗳️ ${this.name(voterId)}: ${v.VOTE}${reason ? ` - "${reason}"` : ""}`,
            });
        }
        const elected = electionPasses(ja.length, nein.length);
        ctx.emit("vote.tallied", {
            ballot, title: `Elect ${pName} and ${cName}?`, counts: { [P.JA]: ja.length, [P.NEIN]: nein.length }, margin: Math.abs(ja.length - nein.length),
            outcome: elected ? `${pName} and ${cName} are elected.` : "The election fails.",
        }, { text: `📊 ${P.JA} ${ja.length}, ${P.NEIN} ${nein.length}: ${elected ? `${pName} and ${cName} are elected` : "the election fails"}` });
        ctx.emit("secret-hitler.government", { round: this.round, president, chancellor, elected, ja, nein });
        const votes = `${P.JA} ${this.names(ja).join(", ") || "nobody"}; ${P.NEIN} ${this.names(nein).join(", ") || "nobody"}`;

        if (!elected) {
            this.tracker++;
            this.government = {};
            this.history.push(`Round ${this.round}: ${pName} nominated ${cName} - rejected (${votes}). Election tracker ${this.tracker}/${CHAOS}.`);
            if (this.tracker >= CHAOS) return this.chaos();
            ctx.narrate(`🗳️ The election tracker moves to ${this.tracker} of ${CHAOS}.${this.tracker === CHAOS - 1 ? " One more failed election and the top policy is enacted!" : ""}`);
            this.refresh();
            return null;
        }

        this.tracker = 0;
        this.lastElected = { president, chancellor };
        this.government = { president, chancellor };
        this.refresh();
        if (this.fascist >= HITLER_ZONE) {
            if (this.role(chancellor) === "hitler") {
                ctx.narrate(`💀 ${cName} is Hitler - and has just been elected Chancellor!`, { tone: "dramatic" });
                return { winner: "fascist", how: "hitler-elected", reason: `Hitler (${cName}) was elected Chancellor` };
            }
            this.notHitler.add(chancellor);
            ctx.narrate(`✅ ${cName} is not Hitler.`, { tone: "dramatic" });
        }
        return this.legislate(president, chancellor, `Round ${this.round}: ${pName} (President) and ${cName} (Chancellor) - elected (${votes}).`);
    }

    /** Three failed elections in a row: the top policy is enacted without a power, and term limits are forgotten */
    private chaos(): Ending | null {
        const { ctx } = this;
        ctx.narrate("🌀 Three failed elections! The country is thrown into chaos, and the top policy is enacted.", { tone: "dramatic" });
        const [policy] = this.deck.take(1);
        this.deck.refill();
        this.tracker = 0;
        this.lastElected = undefined;
        this.history.push(`Round ${this.round}: chaos - the top policy was enacted (${POLICY_NAME[policy]}), and term limits reset.`);
        const ending = this.enact(policy);
        this.refresh();
        return ending;
    }

    // ------------------------------------------------------------- legislative session

    private async legislate(president: PlayerId, chancellor: PlayerId, record: string): Promise<Ending | null> {
        const { ctx } = this;
        const [pName, cName] = [this.name(president), this.name(chancellor)];
        ctx.phase("legislative", "Legislative session");

        const drawn = this.deck.take(3);
        const discarded: Policy = drawn.every(p => p === drawn[0])
            ? drawn[0]
            : (await ctx.decide(president, P.discardSpec(this.situation(president), drawn))).DISCARD === "Liberal" ? "liberal" : "fascist";
        const passed = without(drawn, discarded);
        this.deck.discard(discarded);
        this.tell(president, `Round ${this.round}: you drew ${policyCode(drawn)}, discarded a ${POLICY_NAME[discarded]} policy and passed ${policyCode(passed)} to ${cName}.`, "🃏");
        this.tell(chancellor, `Round ${this.round}: President ${pName} passed you ${policyCode(passed)}.`, "📜");

        const vetoOpen = this.fascist >= VETO_ZONE;
        let enacted = await this.chooseLaw(chancellor, pName, passed, vetoOpen);
        if (enacted === null) {
            ctx.narrate(`✋ Chancellor ${cName} proposes to veto this agenda.`, { tone: "dramatic" });
            const v = await ctx.decide(president, P.vetoSpec(this.situation(president), { chancellor: cName, passed, tracker: this.tracker }));
            const agreed = v.AGREE === "yes";
            ctx.say(president, v.SPEECH, "statement", {
                to: chancellor, ...spokenWith(v), label: agreed ? "agrees to the veto" : "refuses the veto",
                text: `🎩 ${pName} ${agreed ? "agrees to" : "refuses"} the veto: "${v.SPEECH}"`,
            });
            ctx.emit("secret-hitler.veto", { round: this.round, president, chancellor, agreed });
            if (agreed) {
                this.deck.discard(...passed);
                this.deck.refill();
                this.tracker++;
                ctx.emit("secret-hitler.legislation", { round: this.round, president, chancellor, drew: policyCode(drawn), passed: policyCode(passed), enacted: null, vetoed: true }, { visibility: SPECTATORS });
                this.history.push(`${record} Vetoed: both policies discarded. Election tracker ${this.tracker}/${CHAOS}.`);
                ctx.narrate(`✋ Veto! Both policies are discarded, and the election tracker moves to ${this.tracker} of ${CHAOS}.`, { tone: "dramatic" });
                this.government = {};
                if (this.tracker >= CHAOS) return this.chaos();
                this.refresh();
                return null;
            }
            ctx.narrate(`🙅 ${pName} refuses the veto, so ${cName} must enact a policy.`);
            enacted = (await this.chooseLaw(chancellor, pName, passed, false))!;
        }
        this.deck.discard(...without(passed, enacted));
        this.deck.refill();
        ctx.emit("secret-hitler.legislation", { round: this.round, president, chancellor, drew: policyCode(drawn), passed: policyCode(passed), enacted, vetoed: false }, { visibility: SPECTATORS });

        const index = this.history.push(`${record} ${POLICY_NAME[enacted]} policy enacted.`) - 1;
        const ending = this.enact(enacted, { president, chancellor });
        if (ending) return ending;

        const claims = await this.claims(president, chancellor, enacted, { drew: policyCode(drawn), passed: policyCode(passed) });
        this.history[index] += ` ${pName} claimed ${claims.president ?? "nothing"}; ${cName} claimed ${claims.chancellor ?? "nothing"}.`;

        const power = enacted === "fascist" ? powerFor(this.ids.length, this.fascist) : null;
        return power ? this.usePower(president, power) : null;
    }

    /** The Chancellor's pick, or null for a veto proposal; a pair of the same policy needs no decision */
    private async chooseLaw(chancellor: PlayerId, president: string, passed: Policy[], vetoOpen: boolean): Promise<Policy | null> {
        if (passed[0] === passed[1] && !vetoOpen) return passed[0];
        const v = await this.ctx.decide(chancellor, P.enactSpec(this.situation(chancellor), { passed, president, vetoOpen }));
        if (v.ENACT === P.VETO) return null;
        return v.ENACT === "Liberal" ? "liberal" : "fascist";
    }

    private enact(policy: Policy, government?: { president: PlayerId; chancellor: PlayerId }): Ending | null {
        const { ctx } = this;
        if (policy === "liberal") this.liberal++;
        else this.fascist++;
        const count = policy === "liberal" ? `${this.liberal} of ${LIBERAL_WIN}` : `${this.fascist} of ${FASCIST_WIN}`;
        ctx.emit("secret-hitler.policy", { policy, liberal: this.liberal, fascist: this.fascist, chaos: !government, ...government });
        ctx.narrate(`${POLICY_EMOJI[policy]} A ${POLICY_NAME[policy]} policy is enacted: that's ${count}.`, { tone: "dramatic" });
        this.updateBoard();

        const winner = policyWinner(this.liberal, this.fascist);
        if (winner) return { winner, how: "policies", reason: winner === "liberal" ? `${LIBERAL_WIN} Liberal policies were enacted` : `${FASCIST_WIN} Fascist policies were enacted` };
        if (policy === "fascist" && this.fascist === HITLER_ZONE) ctx.narrate("⚠️ Three Fascist policies! From now on, if Hitler is elected Chancellor, the Fascists win.", { tone: "dramatic" });
        if (policy === "fascist" && this.fascist === VETO_ZONE) ctx.narrate("✋ Five Fascist policies: the veto is unlocked.");
        return null;
    }

    /** After the session, the President and then the Chancellor tell the table what they saw (or not) */
    private async claims(president: PlayerId, chancellor: PlayerId, enacted: Policy, truth: { drew: string; passed: string }) {
        const { ctx } = this;
        const [pName, cName] = [this.name(president), this.name(chancellor)];

        const pv = await ctx.decide(president, P.presidentClaimSpec(this.situation(president), { chancellor: cName, enacted, truth: `you drew ${truth.drew} and passed ${truth.passed}` }));
        const presidentClaim = pv.CLAIM === P.NO_CLAIM ? null : pv.CLAIM;
        ctx.emit("secret-hitler.claim", { round: this.round, playerId: president, office: "president", claim: presidentClaim });
        ctx.say(president, pv.SPEECH, "statement", {
            ...spokenWith(pv), label: presidentClaim ? `claims ${presidentClaim}` : "won't say what they drew",
            text: `🗣️ ${pName} (President)${presidentClaim ? ` [claims ${presidentClaim}]` : ""}: "${pv.SPEECH}"`,
        });

        const cv = await ctx.decide(chancellor, P.chancellorClaimSpec(this.situation(chancellor), { president: pName, presidentClaim, enacted, truth: truth.passed }));
        const chancellorClaim = cv.CLAIM === P.NO_CLAIM ? null : cv.CLAIM;
        ctx.emit("secret-hitler.claim", { round: this.round, playerId: chancellor, office: "chancellor", claim: chancellorClaim });
        ctx.say(chancellor, cv.SPEECH, "statement", {
            ...spokenWith(cv), label: chancellorClaim ? `claims ${chancellorClaim}` : "won't say what they got",
            text: `🗣️ ${cName} (Chancellor)${chancellorClaim ? ` [claims ${chancellorClaim}]` : ""}: "${cv.SPEECH}"`,
        });
        if (presidentClaim && chancellorClaim && claimsConflict(presidentClaim, chancellorClaim)) {
            ctx.narrate(`⚡ Their stories don't match: ${pName} says they passed ${presidentClaim.split("→")[1]}, ${cName} says they got ${chancellorClaim}.`);
        }

        await collectReactions(ctx, {
            authorId: chancellor, content: cv.SPEECH, what: "about the legislative session",
            frequency: ctx.config.reactionFrequency, exclude: [...this.dead],
        });
        return { president: presidentClaim, chancellor: chancellorClaim };
    }

    // ------------------------------------------------------------- presidential powers

    private async usePower(president: PlayerId, power: Power): Promise<Ending | null> {
        const { ctx } = this;
        const pName = this.name(president);
        const others = this.alive().filter(id => id !== president);
        ctx.phase("executive", `${POWER_EMOJI[power]} Presidential power: ${POWER_NAME[power]}`);

        switch (power) {
            case "investigate": {
                const targets = others.filter(id => !this.investigated.has(id));
                if (!targets.length) return null;
                const v = await ctx.decide(president, P.investigateSpec(this.situation(president), this.names(targets)));
                const target = this.byName(v.TARGET);
                const tName = this.name(target);
                const party = teamOf(this.role(target)) === "liberal" ? "Liberal" : "Fascist";
                this.investigated.add(target);
                ctx.narrate(`🔍 ${pName} investigates ${tName}'s loyalty.`);
                this.tell(president, `You investigated ${tName}: their party membership card says ${party}.`, "🔍");
                ctx.emit("secret-hitler.investigation", { round: this.round, president, target, party }, { visibility: SPECTATORS });

                const c = await ctx.decide(president, P.investigationClaimSpec(this.situation(president), { target: tName, party }));
                const claim = c.RESULT === P.NO_CLAIM ? null : c.RESULT;
                ctx.emit("secret-hitler.claim", { round: this.round, playerId: president, office: "investigation", target, claim });
                ctx.say(president, c.SPEECH, claim === "Fascist" ? "accusation" : "statement", {
                    to: target, ...spokenWith(c), label: claim ? `says ${tName} is ${claim}` : "keeps the result secret",
                    text: `🔍 ${pName}${claim ? ` [says ${tName} is ${claim}]` : ""}: "${c.SPEECH}"`,
                });
                this.history.push(`Round ${this.round}: ${pName} investigated ${tName} and ${claim ? `said: ${claim}` : "kept the result secret"}.`);
                await collectReactions(ctx, {
                    authorId: president, content: c.SPEECH, what: `after investigating ${tName}`,
                    frequency: ctx.config.reactionFrequency, exclude: [...this.dead],
                });
                return null;
            }
            case "special-election": {
                const v = await ctx.decide(president, P.specialElectionSpec(this.situation(president), this.names(others)));
                const candidate = this.byName(v.CANDIDATE);
                const name = this.name(candidate);
                this.special = candidate;
                ctx.say(president, v.SPEECH, "statement", {
                    to: candidate, ...spokenWith(v), label: `makes ${name} the next candidate`,
                    text: `🎟️ ${pName} calls a special election for ${name}: "${v.SPEECH}"`,
                });
                this.history.push(`Round ${this.round}: ${pName} called a special election - ${name} is the next Presidential candidate.`);
                return null;
            }
            case "peek": {
                const top = this.deck.peek(3);
                ctx.narrate(`👀 ${pName} peeks at the top three policies.`);
                this.tell(president, `You peeked at the top three policies: ${policyCode(top)} (in order: ${top.map(p => POLICY_NAME[p]).join(", ")}).`, "👀");
                const v = await ctx.decide(president, P.peekSpec(this.situation(president), top));
                if (v.SPEECH) {
                    ctx.say(president, v.SPEECH, "statement", { ...spokenWith(v), label: "about the peek", text: `👀 ${pName}: "${v.SPEECH}"` });
                }
                this.history.push(`Round ${this.round}: ${pName} peeked at the top three policies${v.SPEECH ? ` and said: "${v.SPEECH}"` : " and said nothing"}.`);
                return null;
            }
            case "execute": {
                const v = await ctx.decide(president, P.executeSpec(this.situation(president), this.names(others)));
                const target = this.byName(v.TARGET);
                const tName = this.name(target);
                ctx.say(president, v.SPEECH, "accusation", {
                    to: target, ...spokenWith(v), label: `executes ${tName}`,
                    text: `🔫 ${pName} executes ${tName}: "${v.SPEECH}"`,
                });
                this.dead.add(target);
                const wasHitler = this.role(target) === "hitler";
                ctx.emit("secret-hitler.execution", { round: this.round, president, target, wasHitler });
                if (wasHitler) {
                    ctx.narrate(`💀 ${tName} is executed... and ${tName} was Hitler!`, { tone: "dramatic" });
                    return { winner: "liberal", how: "hitler-executed", reason: `Hitler (${tName}) was executed` };
                }
                this.notHitler.add(target);
                ctx.narrate(`⚰️ ${tName} has been executed. ${tName} was not Hitler.`, { tone: "dramatic" });
                this.history.push(`Round ${this.round}: ${pName} executed ${tName}, who was not Hitler (their role stays secret).`);
                this.refresh();
                return null;
            }
        }
    }

    // ------------------------------------------------------------- the end

    private finish(ending: Ending): GameOutcome {
        const { ctx } = this;
        this.government = {};
        this.refresh();
        ctx.phase("reveal", "Roles revealed");
        const roles: GameOutcome["roles"] = {};
        for (const p of ctx.players) {
            const role = this.role(p.id);
            const executed = this.dead.has(p.id);
            roles[p.id] = { role: ROLE_NAME[role], team: teamOf(role) };
            ctx.emit("player.revealed", { playerId: p.id, role: ROLE_NAME[role], team: teamOf(role), ...(executed ? { detail: "executed" } : {}) }, {
                text: `${ROLE_EMOJI[role]} ${p.name}: ${ROLE_NAME[role]}${executed ? " (executed)" : ""}`,
            });
        }
        const winners = this.ids.filter(id => teamOf(this.role(id)) === ending.winner);
        ctx.emit("secret-hitler.result", {
            winner: ending.winner, how: ending.how, liberal: this.liberal, fascist: this.fascist, rounds: this.round,
            roles: Object.fromEntries(this.roles), dead: [...this.dead],
        }, { visibility: SPECTATORS });
        ctx.emit("game.ended", { winningTeams: [ending.winner], winners, reason: ending.reason }, { text: `🏆 ${TEAM_NAME[ending.winner]} win! ${ending.reason}.` });
        return { winningTeams: [ending.winner], winners, reason: ending.reason, roles, tags: { players: String(this.ids.length) } };
    }
}

// ------------------------------------------------------------- highlights

interface ResultData {
    winner: Team;
    how: Ending["how"];
    liberal: number;
    fascist: number;
    roles: Record<PlayerId, Role>;
}

function findMoments(record: GameRecord): Moment[] {
    const result = record.events.find(e => e.type === "secret-hitler.result");
    if (!result) return [];
    const d = result.data as ResultData;
    const name = (id: string) => record.seats.find(s => s.id === id)?.name ?? id;
    const team = (id: string) => (d.roles[id] ? teamOf(d.roles[id]) : undefined);
    const moments: Moment[] = [];
    const ended = record.events.find(e => e.type === "game.ended") ?? result;

    if (d.how === "hitler-elected") {
        const government = [...record.events].reverse().find(e => e.type === "secret-hitler.government" && e.data.elected);
        moments.push({ seq: government?.seq ?? ended.seq, weight: 35, title: "Hitler takes power", detail: government ? `${name(government.data.chancellor)} was elected Chancellor with ${d.fascist} Fascist policies down` : undefined });
    }
    if (d.how === "hitler-executed") {
        const shot = record.events.find(e => e.type === "secret-hitler.execution" && e.data.wasHitler);
        moments.push({ seq: shot?.seq ?? ended.seq, weight: 35, title: "Hitler executed", detail: shot ? `${name(shot.data.president)} shot ${name(shot.data.target)}, who was Hitler` : undefined });
    }
    // The losers were one policy from winning, however the game ended
    if ((d.winner === "liberal" && d.fascist === FASCIST_WIN - 1) || (d.winner === "fascist" && d.liberal === LIBERAL_WIN - 1)) {
        moments.push({ seq: ended.seq, weight: 15, title: "Photo finish", detail: `${TEAM_NAME[d.winner === "liberal" ? "fascist" : "liberal"]} were one policy away` });
    }

    // Stories that don't match: the President's "passed" against the Chancellor's "got", with who was telling the truth
    const truth = new Map(record.events.filter(e => e.type === "secret-hitler.legislation").map(e => [e.data.round, e.data]));
    const claims = record.events.filter(e => e.type === "secret-hitler.claim");
    const contested = new Set<number>();
    for (const c of claims) {
        if (c.data.office !== "chancellor" || !c.data.claim) continue;
        const president = claims.find(p => p.data.office === "president" && p.data.round === c.data.round)?.data;
        if (!president?.claim || !claimsConflict(president.claim, c.data.claim) || contested.size >= 2) continue;
        contested.add(c.data.round);
        const real = truth.get(c.data.round);
        const liar = real ? [president.claim.split("→")[1] !== real.passed ? president.playerId : null, c.data.claim !== real.passed ? c.data.playerId : null].filter(Boolean) as string[] : [];
        moments.push({ seq: c.seq, weight: 15, title: "Stories don't match", detail: `${name(president.playerId)} says they passed ${president.claim.split("→")[1]}, ${name(c.data.playerId)} says they got ${c.data.claim}${liar.length ? `; ${liar.map(name).join(" and ")} lied` : ""}` });
    }

    // Lies about the cards that the two stories alone don't give away
    let lies = 0;
    for (const c of claims) {
        const real = truth.get(c.data.round);
        if (c.data.office === "investigation" || !c.data.claim || !real || contested.has(c.data.round) || lies >= 2) continue;
        const president = c.data.office === "president";
        if (c.data.claim === (president ? `${real.drew}→${real.passed}` : real.passed)) continue;
        lies++;
        moments.push({ seq: c.seq, weight: 12, title: "Lied about the cards", detail: `${name(c.data.playerId)} ${president ? `drew ${real.drew} and passed ${real.passed}` : `got ${real.passed}`}, but claimed ${c.data.claim}` });
    }

    // A President who lied about an investigation
    for (const c of claims) {
        if (c.data.office !== "investigation" || !c.data.claim) continue;
        const real = record.events.find(e => e.type === "secret-hitler.investigation" && e.data.round === c.data.round && e.data.target === c.data.target);
        if (real && real.data.party !== c.data.claim) {
            moments.push({ seq: c.seq, weight: 15, title: "Lied about an investigation", detail: `${name(c.data.playerId)} saw ${real.data.party} but told the table ${name(c.data.target)} is ${c.data.claim}` });
        }
    }

    for (const e of record.events) {
        if (e.type === "secret-hitler.execution" && !e.data.wasHitler && team(e.data.president) && team(e.data.president) === team(e.data.target)) {
            const side = team(e.data.target) === "liberal" ? "Liberal" : "Fascist";
            moments.push({ seq: e.seq, weight: 15, title: "Friendly fire", detail: `${name(e.data.president)} executed a fellow ${side}, ${name(e.data.target)}` });
        }
        if (e.type === "secret-hitler.veto" && e.data.agreed) {
            moments.push({ seq: e.seq, weight: 12, title: "Veto!", detail: `${name(e.data.president)} and ${name(e.data.chancellor)} threw out both policies` });
        }
    }
    const chaos = record.events.find(e => e.type === "secret-hitler.policy" && e.data.chaos);
    if (chaos) moments.push({ seq: chaos.seq, weight: 10, title: "Chaos", detail: `Three failed elections forced a ${POLICY_NAME[chaos.data.policy as Policy]} policy through` });
    return moments;
}
