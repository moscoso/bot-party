import { describe, expect, it } from "vitest";
import { MockAIProvider, formatResponder } from "../../__tests__/mocks/provider.mock";
import { GameSession, SeatConfig, createRng } from "../../engine";
import {
    PolicyDeck, Role, claimsConflict, createSecretHitler, dealRoles, electionPasses, eligibleChancellors, fascistTrack, policyCode, powerFor,
    roleCounts, without,
} from "./index";

// ------------------------------------------------------------------ pure rules

describe("Secret Hitler rules (official)", () => {
    it("deals the official teams for 5-10 players, with exactly one Hitler", () => {
        expect([5, 6, 7, 8, 9, 10].map(n => roleCounts(n))).toEqual([
            { liberals: 3, fascists: 1 }, { liberals: 4, fascists: 1 }, { liberals: 4, fascists: 2 },
            { liberals: 5, fascists: 2 }, { liberals: 5, fascists: 3 }, { liberals: 6, fascists: 3 },
        ]);
        expect(() => roleCounts(4)).toThrow(/5-10 players/);
        const roles = [...dealRoles(["a", "b", "c", "d", "e", "f", "g"], createRng(1)).values()];
        expect(roles.filter(r => r === "hitler")).toHaveLength(1);
        expect(roles.filter(r => r === "fascist")).toHaveLength(2);
    });

    it("gives the President the powers printed on each board", () => {
        expect(fascistTrack(5)).toEqual([null, null, "peek", "execute", "execute"]);
        expect(fascistTrack(8)).toEqual([null, "investigate", "special-election", "execute", "execute"]);
        expect(fascistTrack(10)).toEqual(["investigate", "investigate", "special-election", "execute", "execute"]);
        expect(powerFor(7, 2)).toBe("investigate");
        expect(powerFor(7, 6)).toBeNull();
    });

    it("deals from 6 Liberal and 11 Fascist policies, and shuffles the discards back in when fewer than 3 are left", () => {
        const deck = new PolicyDeck(createRng(7));
        expect(policyCode(deck.draw)).toBe("F".repeat(11) + "L".repeat(6));
        const drawn = [1, 2, 3, 4, 5].flatMap(() => deck.take(3));
        expect(deck.size).toBe(2);
        deck.discard(...drawn.slice(0, 14));
        deck.refill();
        expect(deck.size).toBe(16);
        expect(deck.discards).toEqual([]);
        expect(deck.peek(3)).toEqual(deck.take(3));
    });

    it("writes policies Fascist first, and removes one of a kind", () => {
        expect(policyCode(["liberal", "fascist", "liberal"])).toBe("FLL");
        expect(without(["fascist", "liberal", "fascist"], "fascist")).toEqual(["liberal", "fascist"]);
    });

    it("elects on a strict majority: a tie fails", () => {
        expect(electionPasses(4, 3)).toBe(true);
        expect(electionPasses(3, 3)).toBe(false);
    });

    it("term-limits the last elected government, or only its Chancellor with 5 players left", () => {
        const six = ["a", "b", "c", "d", "e", "f"];
        expect(eligibleChancellors("a", six, { president: "b", chancellor: "c" })).toEqual(["d", "e", "f"]);
        expect(eligibleChancellors("a", six)).toEqual(["b", "c", "d", "e", "f"]);
        expect(eligibleChancellors("a", six.slice(0, 5), { president: "b", chancellor: "c" })).toEqual(["b", "d", "e"]);
    });

    it("spots a President and Chancellor whose stories don't match", () => {
        expect(claimsConflict("FFL→FL", "FF")).toBe(true);
        expect(claimsConflict("FFL→FF", "FF")).toBe(false);
    });
});

// ------------------------------------------------------------------ full games with scripted bots

type Pick = (self: string, field: string, options: string[], prompt: string, roles: Map<string, Role>) => string | undefined;

const seats = (n: number): SeatConfig[] => Array.from({ length: n }, (_, i) => ({ kind: "ai", provider: (["anthropic", "openai", "google"] as const)[i % 3] }));

function play(players: number, pick: Pick = () => undefined, seed = 1, config: Record<string, unknown> = { reactionFrequency: "never" }) {
    const providers = new Map<string, MockAIProvider>();
    const roles = new Map<string, Role>();
    const session = new GameSession({
        game: createSecretHitler(), seats: seats(players), config, seed,
        createProvider: seat => {
            const provider = new MockAIProvider(formatResponder((field, options, prompt) => pick(seat.id, field, options, prompt, roles) ?? options[0]));
            providers.set(seat.id, provider);
            return provider;
        },
    });
    // Scripted bots may "cheat" and know everyone's role
    session.subscribe({ kind: "omniscient" }, e => {
        if (e.type === "player.briefed") roles.set(e.data.playerId, /Hitler/.test(e.data.summary) ? "hitler" : /Fascist/.test(e.data.summary) ? "fascist" : "liberal");
    });
    return { session, providers, roles };
}

const hitlerOf = (roles: Map<string, Role>) => [...roles].find(([, r]) => r === "hitler")![0];
const notHitler = (options: string[], roles: Map<string, Role>) => options.find(o => roles.get(o) !== "hitler");
const events = (session: GameSession, type: string) => session.events.filter(e => e.type === type);
const result = (session: GameSession) => events(session, "secret-hitler.result")[0].data;

/** Everyone votes Ja!, Presidents bury Liberals, Chancellors enact Fascists; nobody elects or shoots Hitler unless told to */
const fascistTable = (overrides: Partial<Record<string, (self: string, options: string[], prompt: string, roles: Map<string, Role>) => string | undefined>> = {}): Pick =>
    (self, field, options, prompt, roles) => {
        if (overrides[field]) return overrides[field]!(self, options, prompt, roles);
        if (field === "VOTE") return "Ja!";
        if (field === "DISCARD") return options.includes("Liberal") ? "Liberal" : undefined;
        if (field === "ENACT") return options.includes("Fascist") ? "Fascist" : undefined;
        if (field === "CHANCELLOR" || field === "TARGET" || field === "CANDIDATE") return notHitler(options, roles);
    };

describe("Secret Hitler games", () => {
    it("plays a whole 7-player game: night, elections, sessions, claims, powers, roles revealed", async () => {
        const { session } = play(7);
        const record = await session.run();
        expect(session.status).toBe("finished");
        expect(record!.outcome.winningTeams).toHaveLength(1);
        expect(events(session, "player.revealed")).toHaveLength(7);

        const r = result(session);
        expect(events(session, "secret-hitler.policy")).toHaveLength(r.liberal + r.fascist);
        // Every living player votes in every election
        for (const government of events(session, "secret-hitler.government")) {
            const alive = 7 - events(session, "secret-hitler.execution").filter(e => e.seq < government.seq).length;
            expect(government.data.ja.length + government.data.nein.length).toBe(alive);
        }
        // Each elected government's President and Chancellor both claim what they saw
        const sessions = events(session, "secret-hitler.legislation").length;
        expect(events(session, "secret-hitler.claim").filter(e => e.data.office !== "investigation").length).toBeLessThanOrEqual(2 * sessions);
        expect(record!.outcome.tags).toEqual({ players: "7" });
        // Everyone votes every round, so vote thoughts are routine: listed, not played out before each reveal
        const thoughts = events(session, "player.thought");
        expect(thoughts.filter(t => t.data.decision === "secret-hitler.vote").every(t => t.data.minor === true)).toBe(true);
        expect(thoughts.filter(t => t.data.decision === "secret-hitler.nominate").every(t => t.data.minor === undefined)).toBe(true);
    });

    it("the Liberals win by enacting five Liberal policies", async () => {
        const { session } = play(7, (self, field, options, _p, roles) => {
            if (field === "VOTE") return "Ja!";
            if (field === "DISCARD") return options.includes("Fascist") ? "Fascist" : undefined;
            if (field === "ENACT") return options.includes("Liberal") ? "Liberal" : undefined;
            if (field === "CHANCELLOR" || field === "TARGET" || field === "CANDIDATE") return notHitler(options, roles);
        });
        const record = await session.run();
        expect(record!.outcome.winningTeams).toEqual(["liberal"]);
        expect(record!.outcome.reason).toBe("5 Liberal policies were enacted");
        expect(result(session).liberal).toBe(5);
    });

    it("the Fascists win when Hitler is elected Chancellor after three Fascist policies", async () => {
        const { session, roles } = play(7, fascistTable({ CHANCELLOR: (_s, options, _p, r) => options.find(o => r.get(o) === "hitler") ?? notHitler(options, r) }));
        const record = await session.run();
        expect(record!.outcome.winningTeams).toEqual(["fascist"]);
        expect(record!.outcome.reason).toBe(`Hitler (${hitlerOf(roles)}) was elected Chancellor`);
        expect(result(session).fascist).toBeGreaterThanOrEqual(3);
        // Before that, electing Hitler was harmless: the game went on
        const elected = events(session, "secret-hitler.government").filter(g => g.data.elected && g.data.chancellor === hitlerOf(roles));
        expect(elected.length).toBeGreaterThanOrEqual(1);
        expect(createSecretHitler().findMoments!(record!).map(m => m.title)).toContain("Hitler takes power");
    });

    it("the Liberals win by executing Hitler", async () => {
        // 5 players: the 4th Fascist policy gives the President an execution
        const { session, roles } = play(5, fascistTable({ TARGET: (_s, options, _p, r) => options.find(o => r.get(o) === "hitler") }), 3);
        const record = await session.run();
        expect(record!.outcome.winningTeams).toEqual(["liberal"]);
        expect(record!.outcome.reason).toBe(`Hitler (${hitlerOf(roles)}) was executed`);
        expect(events(session, "secret-hitler.execution").map(e => e.data.wasHitler)).toEqual([true]);
        expect(createSecretHitler().findMoments!(record!).map(m => m.title)).toContain("Hitler executed");
    });

    it("executed players are out of the game, and everyone hears they weren't Hitler", async () => {
        const { session } = play(5, fascistTable({ TARGET: (_s, options, _p, r) => options.find(o => r.get(o) === "liberal") }), 3);
        await session.run();
        const executions = events(session, "secret-hitler.execution");
        expect(executions).toHaveLength(2);
        for (const shot of executions) {
            expect(shot.data.wasHitler).toBe(false);
            const later = session.events.filter(e => e.seq > shot.seq);
            expect(later.some(e => (e.type === "vote.cast" && e.data.voterId === shot.data.target) || (e.type === "player.spoke" && e.data.playerId === shot.data.target))).toBe(false);
            expect(later.find(e => e.type === "narration")!.data.text).toMatch(/was not Hitler/);
        }
        // 5 players, then 4, then 3 voting
        expect(events(session, "secret-hitler.government").map(g => g.data.ja.length + g.data.nein.length).at(-1)).toBe(3);
    });

    it("three failed elections in a row enact the top policy, with no power", async () => {
        const { session } = play(7, (_self, field) => (field === "VOTE" ? "Nein" : undefined));
        await session.run();
        const policies = events(session, "secret-hitler.policy");
        expect(policies.length).toBeGreaterThan(0);
        expect(policies.every(p => p.data.chaos)).toBe(true);
        expect(events(session, "secret-hitler.government")).toHaveLength(3 * policies.length);
        expect(events(session, "secret-hitler.legislation")).toHaveLength(0);
        expect(session.events.some(e => e.type === "phase.started" && e.data.phase === "executive")).toBe(false);
    });

    const vetoing = (agree: "yes" | "no") => fascistTable({
        ENACT: (_s, options) => (options.includes("veto") ? "veto" : options.includes("Fascist") ? "Fascist" : undefined),
        AGREE: () => agree,
    });
    const enactPrompts = (providers: Map<string, MockAIProvider>) => [...providers.values()].flatMap(p => p.prompts).filter(p => p.includes("ENACT: <one of:"));

    it("after five Fascist policies the Chancellor can propose a veto; agreed, both policies are discarded and the tracker moves", async () => {
        const { session, providers } = play(7, vetoing("yes"));
        await session.run();
        const vetoes = events(session, "secret-hitler.veto");
        expect(vetoes.length).toBeGreaterThan(0);
        expect(vetoes.every(v => v.data.agreed)).toBe(true);
        expect(events(session, "secret-hitler.legislation").filter(l => l.data.vetoed)).toHaveLength(vetoes.length);
        expect(session.events.some(e => e.type === "narration" && e.data.text.startsWith("✋ Veto! Both policies are discarded, and the election tracker moves to 1 of 3."))).toBe(true);
        // The veto is only offered once 5 Fascist policies are down
        for (const prompt of enactPrompts(providers)) {
            const offered = /ENACT: <one of: [^>]*veto/.test(prompt);
            expect(/Fascist 5\/6/.test(prompt)).toBe(offered);
        }
    });

    it("a refused veto makes the Chancellor enact one of the two", async () => {
        // Once the veto is unlocked, Presidents pass one of each, so the Chancellor has a real choice after a refusal
        const mixed = (prompt: string) => ((prompt.match(/You drew three policies: ([^.]+)\./)?.[1].match(/Fascist/g) ?? []).length === 2 ? "Fascist" : "Liberal");
        let choices = 0;
        // A few seeds, until one deals a refused veto with two different policies left
        for (let seed = 1; seed <= 10 && choices === 0; seed++) {
            const { session } = play(7, (self, field, options, prompt, roles) => (field === "DISCARD" && /Fascist 5\/6/.test(prompt)
                ? mixed(prompt)
                : vetoing("no")(self, field, options, prompt, roles)), seed);
            await session.run();
            const vetoes = events(session, "secret-hitler.veto");
            expect(vetoes.length).toBeGreaterThan(0);
            for (const veto of vetoes) {
                expect(veto.data.agreed).toBe(false);
                const law = events(session, "secret-hitler.legislation").find(l => l.seq > veto.seq)!;
                expect(law.data).toMatchObject({ round: veto.data.round, vetoed: false });
                expect(law.data.passed).toContain(law.data.enacted === "fascist" ? "F" : "L");
                // Two different policies: asked again, without the veto. Two of a kind: no choice left to make.
                const again = events(session, "ai.exchange").filter(e => e.data.decision === "secret-hitler.enact" && e.seq > veto.seq && e.seq < law.seq);
                expect(again).toHaveLength(law.data.passed === "FL" ? 1 : 0);
                for (const e of again) expect(e.data.prompt).not.toMatch(/ENACT: <one of: [^>]*veto/);
                choices += again.length;
            }
        }
        expect(choices).toBeGreaterThan(0);
    });

    it("a Special Election makes the chosen player President, then the order carries on from the caller's left", async () => {
        const { session } = play(7, fascistTable({ CANDIDATE: (_s, options, _p, r) => [...options].reverse().find(o => r.get(o) !== "hitler") }));
        await session.run();
        const ids = session.seats.map(s => s.id);
        const call = events(session, "decision.requested").find(e => e.data.kind === "secret-hitler.special-election")!;
        const caller = call.data.playerId;
        const governments = events(session, "secret-hitler.government");
        const after = governments.filter(g => g.seq > call.seq);
        const candidate = events(session, "player.spoke").find(e => e.seq > call.seq && e.data.playerId === caller)!.data.to;
        expect(after[0].data.president).toBe(candidate);
        const dead = new Set(events(session, "secret-hitler.execution").filter(e => e.seq < after[1].seq).map(e => e.data.target));
        let next = (ids.indexOf(caller) + 1) % ids.length;
        while (dead.has(ids[next])) next = (next + 1) % ids.length;
        expect(after[1].data.president).toBe(ids[next]);
    });

    it("keeps secrets: roles, draws and investigations reach only the players who should know", async () => {
        const { session, providers, roles } = play(7, fascistTable());
        await session.run();
        const hitler = hitlerOf(roles);
        for (const [id, provider] of providers) {
            const role = roles.get(id)!;
            // Fascists know Hitler; at 7 players Hitler and the Liberals don't know the Fascists
            expect(provider.systemPrompt.includes(`Hitler is ${hitler}`)).toBe(role === "fascist");
            if (role !== "fascist") expect(provider.systemPrompt).not.toMatch(/fellow Fascist/);
        }
        const secrets = events(session, "secret-hitler.info");
        expect(secrets.length).toBeGreaterThan(0);
        for (const secret of secrets) {
            expect(secret.visibility).toEqual({ scope: "players", playerIds: [secret.data.playerId] });
            for (const [id, provider] of providers) {
                if (id !== secret.data.playerId) expect(provider.prompts.join("\n")).not.toContain(secret.data.text);
            }
        }
        expect(events(session, "secret-hitler.investigation").every(e => e.visibility.scope === "spectators")).toBe(true);
    });

    it("never offers a term-limited player as Chancellor", async () => {
        const { session, providers } = play(7, fascistTable());
        await session.run();
        const elected = events(session, "secret-hitler.government").filter(g => g.data.elected);
        const nominations = [...providers.values()].flatMap(p => p.prompts).filter(p => p.includes("CHANCELLOR: <one of:"));
        expect(nominations.length).toBeGreaterThan(1);
        const second = nominations.find(p => p.includes("GAME STATE (round 2)"))!;
        const options = second.match(/CHANCELLOR: <one of: (.+)>/)![1].split(" | ");
        expect(options).not.toContain(elected[0].data.president);
        expect(options).not.toContain(elected[0].data.chancellor);
    });

    it("rejects tables outside 5-10 players", () => {
        expect(() => play(4)).toThrow(/5-10 players/);
        expect(() => play(11)).toThrow(/5-10 players/);
    });
});

describe("Secret Hitler highlight moments", () => {
    const record = (events: any[], result: any): any => ({
        seats: ["A", "B", "C", "D", "E"].map(id => ({ id, name: id, kind: "ai" })),
        outcome: { winningTeams: [result.winner], winners: [], reason: "", roles: {} },
        events: [...events, { seq: 99, type: "secret-hitler.result", data: result }],
    });
    const roles = { A: "liberal", B: "fascist", C: "hitler", D: "liberal", E: "liberal" };

    it("flags stories that don't match (and who lied), lies about investigations, and friendly fire", () => {
        const moments = createSecretHitler().findMoments!(record([
            { seq: 1, type: "secret-hitler.legislation", data: { round: 1, president: "A", chancellor: "B", drew: "FFL", passed: "FL", enacted: "fascist" } },
            { seq: 2, type: "secret-hitler.claim", data: { round: 1, playerId: "A", office: "president", claim: "FFL→FL" } },
            { seq: 3, type: "secret-hitler.claim", data: { round: 1, playerId: "B", office: "chancellor", claim: "FF" } },
            { seq: 4, type: "secret-hitler.investigation", data: { round: 2, president: "B", target: "A", party: "Liberal" } },
            { seq: 5, type: "secret-hitler.claim", data: { round: 2, playerId: "B", office: "investigation", target: "A", claim: "Fascist" } },
            { seq: 6, type: "secret-hitler.execution", data: { round: 3, president: "D", target: "E", wasHitler: false } },
        ], { winner: "fascist", how: "policies", liberal: 4, fascist: 6, roles }));
        const byTitle = Object.fromEntries(moments.map(m => [m.title, m.detail]));
        expect(byTitle["Stories don't match"]).toBe("A says they passed FL, B says they got FF; B lied");
        expect(byTitle["Lied about an investigation"]).toBe("B saw Liberal but told the table A is Fascist");
        expect(byTitle["Friendly fire"]).toBe("D executed a fellow Liberal, E");
        expect(byTitle["Photo finish"]).toBe("The Liberals were one policy away");
    });

    it("flags a lie about the cards that the two stories don't give away", () => {
        const moments = createSecretHitler().findMoments!(record([
            { seq: 1, type: "secret-hitler.legislation", data: { round: 7, president: "C", chancellor: "D", drew: "FFL", passed: "FF", enacted: "fascist" } },
            { seq: 2, type: "secret-hitler.claim", data: { round: 7, playerId: "C", office: "president", claim: "FFF→FF" } },
            { seq: 3, type: "secret-hitler.claim", data: { round: 7, playerId: "D", office: "chancellor", claim: "FF" } },
        ], { winner: "fascist", how: "hitler-elected", liberal: 4, fascist: 3, roles }));
        const lies = moments.filter(m => m.title === "Lied about the cards");
        expect(lies.map(m => m.detail)).toEqual(["C drew FFL and passed FF, but claimed FFF→FF"]);
        expect(moments.map(m => m.title)).toContain("Photo finish");
    });
});
