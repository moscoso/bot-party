import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MockAIProvider, formatResponder } from "../../__tests__/mocks/provider.mock";
import { GameSession, SeatConfig } from "../../engine";
import { BUILT_IN_LOCATIONS, LocationStore, createSpyfall } from "./index";

type Pick = (self: string, field: string, options: string[], prompt: string, table: Table) => string | undefined;

interface Table {
    spy: () => string;
    location: () => string;
}

const ais = (n: number): SeatConfig[] => Array.from({ length: n }, (_, i) => ({ kind: "ai" as const, provider: (["anthropic", "openai", "google"] as const)[i % 3] }));

function play(seats: SeatConfig[], config: Record<string, unknown>, pick: Pick = () => undefined, store = new LocationStore(), seed = 11) {
    const providers = new Map<string, MockAIProvider>();
    const table: Table = {
        spy: () => [...providers].find(([, p]) => p.systemPrompt.includes("YOU ARE THE SPY"))![0],
        location: () => [...providers.values()].map(p => p.systemPrompt.match(/📍 LOCATION: (.+)/)?.[1]).find(Boolean)!,
    };
    const session = new GameSession({
        game: createSpyfall(store),
        seats,
        config,
        seed,
        createProvider: seat => {
            const provider = new MockAIProvider(formatResponder((field, options, prompt) =>
                pick(seat.id, field, options, prompt, table) ?? options[0]));
            providers.set(seat.id, provider);
            return provider;
        },
    });
    return { session, providers, table };
}

const types = (session: GameSession) => session.events.map(e => e.type);

describe("Spyfall on the engine", () => {
    it("plays a full game and reveals every role", async () => {
        const { session } = play(ais(4), { rounds: 3, reactionFrequency: "never" });
        const record = await session.run();
        expect(session.status).toBe("finished");
        expect(record!.outcome.winners.length).toBeGreaterThan(0);
        expect(Object.keys(record!.outcome.roles)).toHaveLength(4);
        expect(Object.values(record!.outcome.roles).filter(r => r.role === "Spy")).toHaveLength(1);
        expect(session.events.filter(e => e.type === "player.revealed")).toHaveLength(4);
        expect(types(session)).toContain("game.ended");
        expect(session.events.filter(e => e.type === "player.spoke" && e.data.style === "question")).toHaveLength(3);
    });

    it("lets everyone hear every question and answer", async () => {
        const { session, providers } = play(ais(4), { rounds: 4, reactionFrequency: "never" });
        await session.run();
        const spoken = session.events.filter(e => e.type === "player.spoke").map(e => e.data.text as string);
        for (const [id, provider] of providers) {
            const heard = provider.prompts.join("\n");
            const others = session.events.filter(e => e.type === "player.spoke" && e.data.playerId !== id && e.seq < session.events.length - 20);
            for (const e of others) expect(heard).toContain(e.data.text);
        }
        expect(spoken.length).toBeGreaterThan(0);
    });

    it("civilians win when they catch the spy and the spy guesses wrong", async () => {
        const { session, table } = play(ais(4), { rounds: 2, reactionFrequency: "never" }, (self, field, options, _p, t) => {
            if (field === "VOTE" && options.includes(t.spy())) return t.spy();
            if (field === "GUESS") return options.find(o => o !== t.location());
        });
        const record = await session.run();
        expect(record!.outcome.winningTeams).toEqual(["civilians"]);
        expect(record!.outcome.winners).not.toContain(table.spy());
        expect(session.events.find(e => e.type === "spyfall.guess")?.data).toMatchObject({ when: "caught", correct: false });
    });

    it("a caught spy who names the location still wins", async () => {
        const { session } = play(ais(3), { rounds: 2, reactionFrequency: "never" }, (_s, field, options, _p, t) => {
            if (field === "VOTE" && options.includes(t.spy())) return t.spy();
            if (field === "GUESS") return t.location();
        });
        const record = await session.run();
        expect(record!.outcome.winningTeams).toEqual(["spy"]);
    });

    it("a tied final vote lets the spy escape without a pointless guess", async () => {
        // Claude-1, GPT, Gemini, Claude-2 split 2-2 between Claude-1 and GPT
        const { session } = play(ais(4), { rounds: 1, reactionFrequency: "never" }, (self, field, options) => {
            if (field !== "VOTE") return;
            if (self === "Claude-1") return "GPT";
            if (self === "GPT") return "Claude-1";
            if (self === "Gemini") return "Claude-1";
            return "GPT";
        });
        const record = await session.run();
        const tally = session.events.find(e => e.type === "vote.tallied" && e.data.ballot === "final")!;
        expect(tally.data.margin).toBe(0);
        expect(record!.outcome.winningTeams).toEqual(["spy"]);
        expect(types(session)).not.toContain("spyfall.guess");
    });

    it("runs an accusation once everyone has answered, and convicting the spy goes to the final guess", async () => {
        const { session } = play(ais(3), { rounds: 12, reactionFrequency: "never" }, (self, field, options, _p, t) => {
            if (field === "ACTION") return self === t.spy() ? "question" : (options.includes("accuse") ? "accuse" : "question");
            if (field === "TARGET" && options.includes(t.spy()) && self !== t.spy()) return t.spy();
            if (field === "VOTE" && options.includes("YES")) return self === t.spy() ? "NO" : "YES";
            if (field === "GUESS") return options.find(o => o !== t.location());
        });
        const record = await session.run();
        const accusation = session.events.find(e => e.type === "spyfall.accusation");
        expect(accusation?.data).toMatchObject({ convicted: true, accusedWasSpy: true });
        expect(record!.outcome.winningTeams).toEqual(["civilians"]);
        expect(types(session).filter(t => t === "vote.cast").length).toBeGreaterThanOrEqual(3);
    });

    it("a spy who frames an innocent wins, and that's flagged as a highlight", async () => {
        const game = createSpyfall(new LocationStore());
        const { session } = play(ais(3), { rounds: 12, reactionFrequency: "never" }, (self, field, options, _p, t) => {
            if (field === "ACTION") return self === t.spy() && options.includes("accuse") ? "accuse" : "question";
            if (field === "TARGET" && self === t.spy()) return options.find(o => o !== t.spy());
            if (field === "VOTE" && options.includes("YES")) return "YES";
        });
        const record = await session.run();
        expect(record!.outcome.winningTeams).toEqual(["spy"]);
        expect(game.findMoments!(record!).map(m => m.title)).toContain("Spy frames an innocent");
    });

    it("reactions follow the configured frequency", async () => {
        const lively = play(ais(3), { rounds: 2, reactionFrequency: "always" });
        await lively.session.run();
        expect(types(lively.session)).toContain("player.reacted");

        const quiet = play(ais(3), { rounds: 2, reactionFrequency: "never" });
        await quiet.session.run();
        expect(types(quiet.session)).not.toContain("player.reacted");
    });

    it("the same seed deals the same spy and location", async () => {
        const a = play(ais(4), { rounds: 1, reactionFrequency: "never" }, undefined, new LocationStore(), 99);
        const b = play(ais(4), { rounds: 1, reactionFrequency: "never" }, undefined, new LocationStore(), 99);
        const [ra, rb] = [await a.session.run(), await b.session.run()];
        expect(ra!.outcome.tags).toEqual(rb!.outcome.tags);
        expect(a.table.spy()).toBe(b.table.spy());
    });

    it("rejects an unknown location", () => {
        expect(() => play(ais(3), { location: "Moon Base" })).toThrow(/Unknown location/);
    });
});

describe("LocationStore", () => {
    let dir: string | undefined;
    afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = undefined; });

    it("ships the 30 classic locations with 7-8 unique roles each", () => {
        expect(BUILT_IN_LOCATIONS).toHaveLength(30);
        for (const pack of BUILT_IN_LOCATIONS) {
            expect(pack.roles.length).toBeGreaterThanOrEqual(7);
            expect(new Set(pack.roles).size).toBe(pack.roles.length);
            expect(LocationStore.validate(pack)).toBeNull();
        }
    });

    it("validates custom locations", () => {
        expect(LocationStore.validate({ location: "Moon", roles: ["A", "B"] })).toMatch(/at least 3/);
        expect(LocationStore.validate({ location: "Moon", roles: ["A", "B", "a"] })).toMatch(/duplicate/);
        expect(LocationStore.validate({ location: "", roles: ["A", "B", "C"] })).toMatch(/required/);
        expect(() => new LocationStore().upsert([{ location: "Beach", roles: ["A", "B", "C"] }])).toThrow(/built-in/);
    });

    it("persists custom locations and makes them playable", async () => {
        dir = mkdtempSync(join(tmpdir(), "spyfall-"));
        const file = join(dir, "locations.json");
        new LocationStore(file).upsert([{ location: "Moon Base", roles: ["Astronaut", "Engineer", "Botanist", "Cook"] }]);

        const reloaded = new LocationStore(file);
        expect(reloaded.custom().map(p => p.location)).toEqual(["Moon Base"]);
        expect(reloaded.names()).toContain("Moon Base");

        const { session, table } = play(ais(3), { location: "Moon Base", rounds: 1, reactionFrequency: "never" }, undefined, reloaded);
        const record = await session.run();
        expect(table.location()).toBe("Moon Base");
        expect(record!.outcome.tags).toEqual({ location: "Moon Base" });

        expect(reloaded.remove("Moon Base")).toBe(true);
        expect(new LocationStore(file).custom()).toEqual([]);
    });
});
