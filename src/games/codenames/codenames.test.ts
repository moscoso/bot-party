import { describe, expect, it } from "vitest";
import { MockAIProvider, formatResponder } from "../../__tests__/mocks/provider.mock";
import { GameEvent, GameSession, SeatConfig, createRng } from "../../engine";
import {
    STANDARD_WORDS, assignTeams, clueProblem, createCodenames, makeBoard, maxGuesses, parseCustomWords, pickGuess, remaining, reveal,
} from "./index";

// ------------------------------------------------------------------ rules

describe("Codenames rules", () => {
    it("deals 25 words: 9 for the first team, 8 for the other, 7 bystanders, 1 assassin", () => {
        for (let seed = 1; seed <= 20; seed++) {
            const board = makeBoard(STANDARD_WORDS, createRng(seed));
            const count = (c: string) => board.cards.filter(x => x.color === c).length;
            expect(board.cards).toHaveLength(25);
            expect(new Set(board.cards.map(c => c.word)).size).toBe(25);
            expect(count(board.first)).toBe(9);
            expect(count(board.first === "red" ? "blue" : "red")).toBe(8);
            expect(count("neutral")).toBe(7);
            expect(count("assassin")).toBe(1);
        }
    });

    it("seats teams alternately with seats 1 and 2 as spymasters; 2v2 is the smallest game", () => {
        const t = assignTeams(["A", "B", "C", "D", "E"], "alternate", createRng(1));
        expect(t.members).toEqual({ red: ["A", "C", "E"], blue: ["B", "D"] });
        expect(t.spymaster).toEqual({ red: "A", blue: "B" });
        const r = assignTeams(["A", "B", "C", "D"], "random", createRng(3));
        expect(r.members.red).toHaveLength(2);
        expect(r.members.blue).toHaveLength(2);
        expect(() => assignTeams(["A", "B", "C"], "alternate", createRng(1))).toThrow(/at least 4/);
    });

    it("rejects clues that are board words, forms of them, compounds, or not one word", () => {
        const board = makeBoard(["HORSE", "CAT", "SNOW", ...STANDARD_WORDS.filter(w => !["HORSE", "CAT", "SNOW"].includes(w))].slice(0, 25), createRng(1));
        const has = (w: string) => board.cards.some(c => c.word === w);
        if (has("HORSE")) expect(clueProblem("horseshoe", board)).toMatch(/compound/);
        if (has("CAT")) expect(clueProblem("cats", board)).toMatch(/form of/);
        if (has("SNOW")) expect(clueProblem("Snowman", board)).toMatch(/compound/);
        expect(clueProblem("two words", board)).toMatch(/single word/);
        expect(clueProblem("Zephyr", board)).toBeNull();
        // Revealed words can be used again
        const word = board.cards[0].word;
        board.cards[0].revealed = true;
        expect(clueProblem(word, board)).toBeNull();
    });

    it("allows number + 1 guesses, unlimited for 0", () => {
        expect(maxGuesses("2")).toBe(3);
        expect(maxGuesses("0")).toBe(Infinity);
        expect(maxGuesses("unlimited")).toBe(Infinity);
    });

    it("ends the game on the assassin, and when a team's last word is revealed by anyone", () => {
        const board = makeBoard(STANDARD_WORDS, createRng(5));
        const first = board.first, second = first === "red" ? "blue" : "red";
        const assassin = board.cards.find(c => c.color === "assassin")!.word;
        const bystander = board.cards.find(c => c.color === "neutral")!.word;
        expect(reveal(board, bystander, first)).toMatchObject({ outcome: "neutral" });
        const theirs = board.cards.filter(c => c.color === second).map(c => c.word);
        theirs.slice(0, -1).forEach(w => reveal(board, w, second));
        expect(remaining(board, second)).toBe(1);
        // The first team accidentally reveals the second team's last agent: the second team wins
        expect(reveal(board, theirs.at(-1)!, first)).toMatchObject({ outcome: "opponent", winner: second });

        const fresh = makeBoard(STANDARD_WORDS, createRng(5));
        expect(reveal(fresh, assassin, fresh.first)).toMatchObject({ outcome: "assassin", winner: second });
    });

    it("plays the team's most suggested word, ties going to the lead operative", () => {
        expect(pickGuess([{ playerId: "A", guess: "X" }, { playerId: "B", guess: "Y" }, { playerId: "C", guess: "Y" }], "A")).toBe("Y");
        expect(pickGuess([{ playerId: "A", guess: "X" }, { playerId: "B", guess: "Y" }], "B")).toBe("Y");
        expect(pickGuess([{ playerId: "A", guess: "X" }, { playerId: "B", guess: "Y" }], "Z")).toBe("X");
    });

    it("parses custom word lists", () => {
        const words = Array.from({ length: 25 }, (_, i) => `word${String.fromCharCode(97 + i)}`);
        expect(parseCustomWords(words.join(", "))).toHaveLength(25);
        expect(() => parseCustomWords("a, b, c")).toThrow(/at least 25/);
        expect(() => parseCustomWords([...words, "two words"].join(","))).toThrow(/single word/);
    });
});

// ------------------------------------------------------------------ full games with scripted bots

type Key = Map<string, string>;
type Steer = (self: string, field: string, options: string[], prompt: string, key: Key, teamOf: (id: string) => string) => string | undefined;

const seats = (n: number): SeatConfig[] => Array.from({ length: n }, (_, i) => ({ kind: "ai" as const, provider: (["anthropic", "openai", "google"] as const)[i % 3] }));

function play(n: number, steer: Steer = () => undefined, opts: { config?: Record<string, unknown>; clue?: (self: string, prompt: string, call: number) => string } = {}) {
    const key: Key = new Map();
    const teams = new Map<string, string>();
    const providers = new Map<string, MockAIProvider>();
    const calls = new Map<string, number>();
    const session = new GameSession({
        game: createCodenames(),
        seats: seats(n),
        config: { reactionFrequency: "never", ...opts.config },
        seed: 8,
        createProvider: seat => {
            const provider = new MockAIProvider(formatResponder(
                (field, options, prompt) => steer(seat.id, field, options, prompt, key, id => teams.get(id)!) ?? options[0],
                (field, prompt) => {
                    if (field !== "CLUE") return field === "INTENDED" ? "" : undefined;
                    const call = (calls.get(seat.id) ?? 0) + 1;
                    calls.set(seat.id, call);
                    return opts.clue?.(seat.id, prompt, call) ?? `Zephyr${"x".repeat(call % 3)}`;
                },
            ));
            providers.set(seat.id, provider);
            return provider;
        },
    });
    // Scripted bots may "cheat" and read the key and teams from the spectator stream
    session.subscribe({ kind: "omniscient" }, e => {
        if (e.type === "board.grid" && e.visibility.scope !== "public") for (const c of e.data.cells) key.set(c.text, c.color);
        if (e.type === "player.status" && e.data.team) teams.set(e.data.playerId, e.data.team);
    });
    return { session, providers, key };
}

const of = (session: GameSession, type: string) => session.events.filter(e => e.type === type);

describe("Codenames games", () => {
    it("plays a full 2v2 game: clues, guesses, a winner and the key revealed", async () => {
        const { session } = play(4);
        const record = await session.run();
        expect(session.status).toBe("finished");
        expect(record!.outcome.winners).toHaveLength(2);
        expect(Object.values(record!.outcome.roles).filter(r => r.role === "Spymaster")).toHaveLength(2);
        expect(of(session, "codenames.turn").length).toBeGreaterThan(0);
        expect(of(session, "codenames.turn").length).toBe(of(session, "player.spoke").filter(e => e.data.label === "gives the clue").length);
        expect(record!.outcome.tags).toMatchObject({ words: "standard" });
    });

    it("a team that reads its spymaster perfectly sweeps the board on an unlimited clue", async () => {
        const { session } = play(4, (self, field, options, _p, key, teamOf) => {
            if (field === "NUMBER") return "unlimited";
            if (field === "GUESS") return options.find(w => key.get(w) === teamOf(self));
        });
        const record = await session.run();
        const first = of(session, "codenames.result")[0].data.first;
        expect(record!.outcome.winningTeams).toEqual([first]);
        expect(of(session, "codenames.turn")[0].data.correct).toBe(9);
        expect(createCodenames().findMoments!(record!).map(m => m.title)).toContain("Big connection");
    });

    it("touching the assassin loses on the spot", async () => {
        const { session } = play(4, (_s, field, options, _p, key) => {
            if (field === "GUESS") return options.find(w => key.get(w) === "assassin");
        });
        const record = await session.run();
        const result = of(session, "codenames.result")[0].data;
        expect(result.ending).toBe("assassin");
        expect(record!.outcome.winningTeams).toEqual([result.first === "red" ? "blue" : "red"]);
        expect(of(session, "codenames.turn")).toHaveLength(1);
        expect(createCodenames().findMoments!(record!).map(m => m.title)).toContain("Assassin!");
    });

    it("a clue that's on the board gets a retry with the reason", async () => {
        const { session, providers } = play(4, undefined, {
            clue: (_self, prompt, call) => call === 1 ? prompt.match(/YOUR words still hidden \(\w+\): (\w+)/)![1] : "Zephyr",
        });
        await session.run();
        const spymaster = of(session, "player.spoke").find(e => e.data.label === "gives the clue")!.data.playerId;
        expect(providers.get(spymaster)!.prompts[1]).toMatch(/couldn't be used: .*on the board/);
        expect(of(session, "decision.resolved").filter(e => e.data.source === "fallback")).toEqual([]);
    });

    it("only spymasters (and spectators) ever see the key", async () => {
        const { session, providers } = play(4);
        await session.run();
        // The key is shown to everyone once the game is over
        const keyReveal = session.events.find(e => e.type === "phase.started" && e.data.phase === "reveal")!.seq;
        const statuses = of(session, "player.status").map(e => e.data);
        const spymasters = statuses.filter(s => s.label.includes("spymaster")).map(s => s.playerId);
        const operatives = statuses.filter(s => s.label.includes("operative")).map(s => s.playerId);
        expect(spymasters).toEqual(["Claude-1", "GPT"]);

        for (const op of operatives) {
            const view: GameEvent[] = [];
            session.subscribe({ kind: "player", playerId: op }, e => view.push(e));
            const grids = view.filter(e => e.type === "board.grid" && e.seq < keyReveal);
            expect(grids.length).toBeGreaterThan(0);
            for (const g of grids) for (const c of g.data.cells) if (!c.revealed) expect(c.color).toBeUndefined();
            expect(providers.get(op)!.prompts.join("\n")).not.toContain("ASSASSIN:");
            expect(providers.get(op)!.systemPrompt).not.toContain("THE KEY");
        }
        for (const sm of spymasters) expect(providers.get(sm)!.prompts.join("\n")).toContain("ASSASSIN:");
        // Spymasters never react (they'd leak the key)
        expect(of(session, "player.reacted").some(e => spymasters.includes(e.data.playerId))).toBe(false);
    });

    it("operatives on bigger teams talk it over; the most suggested word is played", async () => {
        // 6 players: Red = seats 1, 3, 5 (two operatives), Blue = seats 2, 4, 6
        const { session } = play(6, (self, field, options, _p, key, teamOf) => {
            if (field === "NUMBER") return "1";
            if (field !== "GUESS") return;
            const mine = options.filter(w => key.get(w) === teamOf(self));
            return mine[0];
        }, { config: { reactionFrequency: "never" } });
        await session.run();
        const firstTurn = of(session, "codenames.turn")[0];
        const suggestions = of(session, "player.spoke").filter(e => e.seq < firstTurn.seq && String(e.data.label).startsWith("suggests"));
        expect(suggestions.length).toBeGreaterThanOrEqual(2);
        const reveals = of(session, "codenames.reveal").filter(e => e.seq < firstTurn.seq);
        expect(reveals[0].data.word).toBe(suggestions[0].data.label.replace("suggests ", ""));
    });

    it("needs at least 4 players", () => {
        expect(() => play(3)).toThrow(/4-10 players/);
    });
});
