import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MockAIProvider, formatResponder } from "../__tests__/mocks/provider.mock";
import { GameDefinition, GameRecord, GameSession, SeatConfig, TokenUsage } from "../engine";
import { createOnuw } from "../games/onuw";
import { LocationStore, createSpyfall } from "../games/spyfall";
import {
    RecordStore, balanceReport, buildTranscript, convertLegacyRecord, estimateCost, generateRecap, isLegacyRecord, leaderboard,
    overview, scoreDrama, wilson,
} from "./index";

const spyfall = createSpyfall(new LocationStore());
const onuw = createOnuw();
const games = (id: string) => (id === "spyfall" ? spyfall : id === "onuw" ? onuw : undefined);
const seats: SeatConfig[] = [{ kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }, { kind: "ai", provider: "google" }];

async function playRecord(game: GameDefinition<any> = spyfall, seed = 1, config: Record<string, unknown> = { rounds: 2, reactionFrequency: "always" }): Promise<GameRecord> {
    const session = new GameSession({ game, seats, config, seed, createProvider: () => new MockAIProvider(formatResponder()) });
    const record = await session.run();
    if (!record) throw new Error(session.error);
    return record;
}

const legacy = {
    gameId: "game-1770492817023",
    timestamp: "2026-02-07T19:33:37.023Z",
    duration: 61000,
    config: { rounds: 3 },
    location: "Theatre",
    players: [
        { id: "GPT", name: "GPT", role: "Usher", isSpy: false, provider: "openai", mode: "stateful" },
        { id: "Claude", name: "Claude", role: "Spy", isSpy: true, provider: "anthropic", mode: "stateless" },
        { id: "You", name: "You", role: "Director", isSpy: false },
    ],
    turns: [{ roundNum: 1, asker: "GPT", askerId: "GPT", target: "Claude", targetId: "Claude", question: "Seen the show?", answer: "Twice!" }],
    votes: [],
    accusations: [],
    winner: "spy",
    endReason: "Spy correctly guessed the location!",
};

describe("legacy records", () => {
    it("converts old Spyfall saves into replayable records", () => {
        expect(isLegacyRecord(legacy)).toBe(true);
        const record = convertLegacyRecord(legacy as any);
        expect(record.schema).toBe(2);
        expect(record.outcome.winners).toEqual(["Claude"]);
        expect(record.outcome.tags).toEqual({ location: "Theatre" });
        expect(record.seats.find(s => s.id === "You")?.kind).toBe("human");
        expect(record.events.filter(e => e.type === "player.spoke")).toHaveLength(2);
        expect(record.meta?.legacy).toBe(true);
    });
});

describe("RecordStore", () => {
    let dir: string;
    beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "records-")); });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("saves, loads, scores, filters and sorts records (including legacy files)", async () => {
        const store = new RecordStore(dir, games);
        const a = store.save(await playRecord(spyfall, 1));
        const b = store.save(await playRecord(onuw, 2, { dayRounds: 1, reactionFrequency: "never" }));
        writeFileSync(join(dir, `${legacy.gameId}.json`), JSON.stringify(legacy));

        expect(a.drama).toBeDefined();
        expect(store.all()).toHaveLength(3);
        expect(store.get(b.id)?.gameType).toBe("onuw");
        expect(store.get("../etc/passwd")).toBeUndefined();

        expect(store.query({ game: "onuw" }).map(r => r.id)).toEqual([b.id]);
        expect(store.query({ q: "theatre" }).map(r => r.id)).toEqual([legacy.gameId]);
        expect(store.query({ provider: "google" }).map(r => r.id).sort()).toEqual([a.id, b.id].sort());
        const byDrama = store.query({ sort: "drama" });
        expect(byDrama[0].drama).toBeGreaterThanOrEqual(byDrama[byDrama.length - 1].drama);

        store.update(a.id, r => { r.meta = { ...r.meta, rating: 1, favorite: true, tags: ["classic"] }; });
        expect(store.query({ favorite: true }).map(r => r.id)).toEqual([a.id]);
        expect(store.query({ sort: "rating" })[0].id).toBe(a.id);
        expect(store.query({ q: "classic" })[0].id).toBe(a.id);
    });
});

describe("drama", () => {
    it("scores games 0-100 and lists highlight moments best-first", async () => {
        const record = await playRecord(spyfall, 3);
        const report = scoreDrama(record, spyfall);
        expect(report.score).toBeGreaterThanOrEqual(0);
        expect(report.score).toBeLessThanOrEqual(100);
        expect(report.moments.map(m => m.weight)).toEqual([...report.moments.map(m => m.weight)].sort((x, y) => y - x));
        expect(report.moments.some(m => m.title === "Lively table")).toBe(true);
    });

    it("counts at most three close votes, deadlocks first", () => {
        const tally = (seq: number, margin: number) => ({ seq, at: seq, type: "vote.tallied", visibility: { scope: "public" }, data: { ballot: `b${seq}`, title: "Elect?", counts: { "Ja!": 3, Nein: 3 - margin }, outcome: "", margin } });
        const record: any = { seats: [], outcome: { winningTeams: [], winners: [], reason: "", roles: {} }, events: [1, 0, 1, 0, 1].map((margin, i) => tally(i + 1, margin)) };
        expect(scoreDrama(record).moments.filter(m => / vote$/.test(m.title)).map(m => m.seq)).toEqual([2, 4, 1]);
    });

    it("never fails because a game's highlight finder throws", async () => {
        const record = await playRecord(spyfall, 3);
        expect(() => scoreDrama(record, { ...spyfall, findMoments: () => { throw new Error("boom"); } })).not.toThrow();
    });
});

describe("stats", () => {
    it("computes Wilson intervals that tighten with more games", () => {
        const [low5, high5] = wilson(3, 5);
        const [low50, high50] = wilson(30, 50);
        expect(low5).toBeLessThan(0.6);
        expect(high5).toBeGreaterThan(0.6);
        expect(high50 - low50).toBeLessThan(high5 - low5);
        expect(wilson(0, 0)).toEqual([0, 0]);
    });

    it("builds leaderboards and balance reports from records", async () => {
        const records = await Promise.all([1, 2, 3, 4, 5, 6].map(seed => playRecord(spyfall, seed, { rounds: 1, reactionFrequency: "never", location: "Beach" })));
        const byProvider = leaderboard(records, "provider");
        expect(byProvider.map(r => r.key).sort()).toEqual(["anthropic", "google", "openai"]);
        expect(byProvider.every(r => r.games === 6)).toBe(true);
        const byTeam = leaderboard(records, "team");
        expect(byTeam.find(r => r.key === "spy")?.games).toBe(6);

        const balance = balanceReport(records);
        expect(balance.games).toBe(6);
        expect(balance.tags.location).toHaveLength(1);
        const beach = balance.tags.location[0];
        expect(beach.games).toBe(6);
        // Scripted bots always vote for the first option, so one side dominates: flagged as unbalanced
        expect(beach.flagged).toBe(Object.values(beach.wins).some(w => w >= 5) || Object.values(beach.wins).every(w => w <= 1));

        const o = overview(records);
        expect(o.games).toBe(6);
        expect(o.byGame.spyfall.games).toBe(6);
    });
});

describe("cost and transcripts", () => {
    it("prices known models and lists the rest", () => {
        const cost = estimateCost({
            seats: [{ id: "A", name: "A", kind: "ai", model: "claude-opus-5" }, { id: "B", name: "B", kind: "ai", model: "mystery-1" }],
            usage: { total: { calls: 2, inputTokens: 0, outputTokens: 0 }, byPlayer: {
                A: { calls: 1, inputTokens: 1_000_000, outputTokens: 100_000 },
                B: { calls: 1, inputTokens: 500, outputTokens: 500 },
            } },
        });
        expect(cost.usd).toBeCloseTo(5 + 2.5);
        expect(cost.unpriced).toEqual(["mystery-1"]);
        expect(cost.tokens).toBe(1_101_000);
    });

    const oneSeat = (model: string, usage: TokenUsage, startedAt?: string) => estimateCost({
        seats: [{ id: "A", name: "A", kind: "ai", model }],
        usage: { total: usage, byPlayer: { A: usage } },
        startedAt,
    });

    it("bills cache reads and writes at their own rates", () => {
        // gpt-6-luna: $0.10 input, $0.01 cached, $0.125 cache write, $0.50 output per million
        const usd = oneSeat("gpt-6-luna", { calls: 1, inputTokens: 3_000_000, cachedInputTokens: 2_000_000, cacheWriteTokens: 500_000, outputTokens: 1_000_000 }).usd;
        expect(usd).toBeCloseTo(0.5 * 0.1 + 2 * 0.01 + 0.5 * 0.125 + 0.5);
        // Records from before cache tracking bill every input token at the full rate
        expect(oneSeat("gpt-6-luna", { calls: 1, inputTokens: 1_000_000, outputTokens: 0 }).usd).toBeCloseTo(0.1);
    });

    it("prices Gemini, including its scheduled 2027 price change", () => {
        const usage = { calls: 1, inputTokens: 1_000_000, outputTokens: 1_000_000 };
        expect(oneSeat("gemini-3.8-flash", usage, "2026-12-31T23:00:00.000Z").usd).toBeCloseTo(0.75 + 3.75);
        expect(oneSeat("gemini-3.8-flash", usage, "2027-01-01T09:00:00.000Z").usd).toBeCloseTo(1.5 + 7.5);
    });

    it("prices dated snapshots like their model, and demo players as free", () => {
        const usage = { calls: 1, inputTokens: 1_000_000, outputTokens: 0 };
        expect(oneSeat("gpt-6-luna-2026-08-01", usage).usd).toBeCloseTo(0.1);
        expect(oneSeat("claude-opus-5-20260601", usage).usd).toBeCloseTo(5);
        expect(oneSeat("demo", usage)).toMatchObject({ usd: 0, unpriced: [] });
    });

    it("writes a public transcript without spoilers and a full one with them", async () => {
        const record = await playRecord(onuw, 4, { dayRounds: 1, reactionFrequency: "never" });
        const full = buildTranscript(record, { spoilers: true });
        const pub = buildTranscript(record, { spoilers: false });
        expect(full).toContain("# One Night Ultimate Werewolf");
        expect(full).toContain("only)");
        expect(pub).not.toContain("only)");
        expect(pub).not.toContain("secret:");
        expect(pub).toContain("Result");
    });

    it("generates a recap from a model reply", async () => {
        const record = await playRecord(spyfall, 5);
        const recap = await generateRecap(record, { provider: "anthropic", providerInstance: new MockAIProvider(formatResponder()) });
        expect(recap.headline).toContain("Mock");
        expect(recap.model).toBe("mock-model");
    });
});
