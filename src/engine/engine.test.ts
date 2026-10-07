import { describe, it, expect } from "vitest";
import { MockAIProvider, formatResponder, type Responder } from "../__tests__/mocks/provider.mock";
import {
    ConfigError, GameDefinition, GameEvent, GameSession, PlayerId, SeatConfig,
    MAX_REACTORS, canSee, cleanDelivery, collectReactions, createRng, fallbackValues, formatInstructions, matchChoice, nameSeats, only,
    parseReply, parseViewer, readConfigFields, validateValues, SPECTATORS, spokenLines, spokenWith, speechText, type DecisionSpec,
} from "./index";

const pickSpec = (options: string[]): DecisionSpec => ({
    kind: "test.pick",
    title: "Pick someone",
    prompt: "Pick a player.",
    fields: [
        { name: "TARGET", type: "choice", label: "Target", options: options.map(value => ({ value })) },
        { name: "WHY", type: "text", label: "Why", maxWords: 10 },
    ],
});

describe("decisions", () => {
    it("formats a reply block the mock and models can follow", () => {
        const block = formatInstructions(pickSpec(["Alice", "Bob"]));
        // The plan comes first (it's also the thought all-seeing viewers see before the player acts), in the player's
        // own voice; never framed as "reasoning", which trips reasoning-extraction classifiers
        expect(block.split("\n")[1]).toMatch(/^PLAN: <your game plan .*first person, in your own voice/);
        expect(block).not.toMatch(/reasoning|thinking|thought/i);
        expect(block).toContain("TARGET: <one of: Alice | Bob>");
        expect(block).toContain("WHY: <Why (max 10 words)>");
    });

    it("parses messy replies: bold labels, bullets, casing, multi-line values", () => {
        const reply = "Sure!\n**THOUGHT:** hmm\nlet me think\n- target: **Bob**\nWhy: \"because\"";
        const values = parseReply(reply, ["TARGET", "WHY"]);
        // THOUGHT is accepted as an alias for the PLAN field
        expect(values.PLAN).toBe("hmm\nlet me think");
        expect(values.TARGET).toBe("Bob");
        expect(values.WHY).toBe("because");
    });

    it("matches choices exactly first, then by containment, ignoring case and 'the'", () => {
        const options = [{ value: "Beach" }, { value: "Space Station" }, { value: "Bank" }];
        expect(matchChoice("the beach!", options)?.value).toBe("Beach");
        expect(matchChoice("I think the space station", options)?.value).toBe("Space Station");
        expect(matchChoice("Moon", options)).toBeUndefined();
    });

    it("validates required fields, choices and cross-field rules", () => {
        const spec: DecisionSpec = { ...pickSpec(["Alice", "Bob"]), validate: v => v.TARGET === "Bob" ? "Not Bob" : null };
        expect(validateValues(spec, { TARGET: "alice", WHY: "x" })).toEqual({ values: { TARGET: "Alice", WHY: "x" }, errors: [] });
        expect(validateValues(spec, { TARGET: "Zed", WHY: "" }).errors).toHaveLength(2);
        expect(validateValues(spec, { TARGET: "Bob", WHY: "x" }).errors).toEqual(["Not Bob"]);
    });

    it("lets optional text fields be left blank or skipped with -", () => {
        const spec: DecisionSpec = { kind: "t", title: "t", prompt: "", fields: [{ name: "NOTE", type: "text", label: "Note", optional: true }] };
        expect(formatInstructions(spec)).toContain("or - to skip");
        expect(validateValues(spec, {})).toEqual({ values: { NOTE: "" }, errors: [] });
        expect(validateValues(spec, { NOTE: "-" })).toEqual({ values: { NOTE: "" }, errors: [] });
        expect(validateValues(spec, { NOTE: "hi" }).values.NOTE).toBe("hi");
    });

    it("fills a missing nice-to-have text field with its default instead of failing", () => {
        const spec: DecisionSpec = { kind: "t", title: "t", prompt: "", fields: [{ name: "NOTE", type: "text", label: "Note", default: "" }] };
        expect(formatInstructions(spec)).not.toContain("or - to skip");
        expect(validateValues(spec, {})).toEqual({ values: { NOTE: "" }, errors: [] });
    });

    it("builds fallbacks that satisfy validation", () => {
        const spec: DecisionSpec = { ...pickSpec(["Alice", "Bob"]), validate: v => v.TARGET === "Bob" ? "Not Bob" : null };
        for (let seed = 0; seed < 10; seed++) expect(fallbackValues(spec, createRng(seed)).TARGET).toBe("Alice");
    });
});

describe("rng", () => {
    it("is deterministic for a seed", () => {
        const a = createRng(42), b = createRng(42);
        expect([a.next(), a.int(10), a.shuffle([1, 2, 3, 4])]).toEqual([b.next(), b.int(10), b.shuffle([1, 2, 3, 4])]);
        expect(createRng(1).next()).not.toBe(createRng(2).next());
    });
});

describe("visibility", () => {
    it("lets each viewer see only what they should", () => {
        const secret = only("Alice");
        expect(canSee({ kind: "omniscient" }, SPECTATORS)).toBe(true);
        expect(canSee({ kind: "audience" }, SPECTATORS)).toBe(false);
        expect(canSee({ kind: "audience" }, secret)).toBe(false);
        expect(canSee({ kind: "player", playerId: "Alice" }, secret)).toBe(true);
        expect(canSee({ kind: "player", playerId: "Bob" }, secret)).toBe(false);
        expect(canSee({ kind: "player", playerId: "Bob" }, SPECTATORS)).toBe(false);
        expect(parseViewer("player:Bob")).toEqual({ kind: "player", playerId: "Bob" });
        expect(() => parseViewer("god")).toThrow();
    });
});

describe("seats", () => {
    it("names duplicates by provider and keeps custom names unique", () => {
        const seats = nameSeats([
            { kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "anthropic" },
            { kind: "ai", provider: "openai" }, { kind: "human" }, { kind: "ai", provider: "google", name: "Claude-1" },
        ]);
        expect(seats.map(s => s.name)).toEqual(["Claude-1", "Claude-2", "GPT", "Human", "Claude-1-2"]);
    });
});

describe("config", () => {
    it("applies defaults and rejects bad values", () => {
        const fields = [{ key: "rounds", label: "Rounds", type: "number" as const, default: 3, min: 1, max: 5 }];
        expect(readConfigFields(fields, {})).toEqual({ rounds: 3 });
        expect(readConfigFields(fields, { rounds: "4" })).toEqual({ rounds: 4 });
        expect(() => readConfigFields(fields, { rounds: 9 })).toThrow(ConfigError);
    });
});

// A tiny game that exercises the context API
const tinyGame: GameDefinition<{ rounds: number }> = {
    id: "tiny", name: "Tiny", tagline: "", description: "", rules: [], minPlayers: 2, maxPlayers: 4, minutes: [1, 1], tags: [], version: "test",
    configFields: () => [{ key: "rounds", label: "Rounds", type: "number", default: 1, min: 1, max: 3 }],
    parseConfig(raw) { return readConfigFields(this.configFields(), raw) as { rounds: number }; },
    async run(ctx) {
        await ctx.brief(Object.fromEntries(ctx.players.map(p => [p.id, { prompt: `You are ${p.name}. SECRET-${p.id}`, summary: `secret of ${p.name}` }])));
        const [a, b] = ctx.players;
        ctx.narrate(`PRIVATE-NOTE for ${a.name}`, { visibility: only(a.id) });
        ctx.say(a.id, "hello table", "statement");
        const votes = await ctx.decideAll(ctx.players.map(p => [p.id, pickSpec(ctx.players.filter(o => o.id !== p.id).map(o => o.name))]));
        for (const [voter, v] of votes) ctx.emit("vote.cast", { ballot: "final", voterId: voter, choice: v.TARGET }, { text: `${ctx.name(voter)} picks ${v.TARGET}` });
        const final = await ctx.decide(b.id, pickSpec([a.name]));
        return { winningTeams: ["all"], winners: ctx.players.map(p => p.id), reason: `picked ${final.TARGET}`, roles: {} };
    },
};

function mockSession(seats: SeatConfig[], responder: Responder = formatResponder(), extra: Partial<ConstructorParameters<typeof GameSession>[0]> = {}) {
    const providers = new Map<PlayerId, MockAIProvider>();
    const session = new GameSession({
        game: tinyGame,
        seats,
        seed: 7,
        createProvider: seat => {
            const p = new MockAIProvider(responder);
            providers.set(seat.id, p);
            return p;
        },
        ...extra,
    });
    return { session, providers };
}

const threeAIs: SeatConfig[] = [
    { kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }, { kind: "ai", provider: "google" },
];

describe("GameSession", () => {
    it("runs a game, delivers only visible events to each AI, and produces a record", async () => {
        const { session, providers } = mockSession(threeAIs);
        const record = await session.run();

        expect(session.status).toBe("finished");
        expect(record?.outcome.reason).toBe("picked Claude");
        expect(record?.usage.total.calls).toBe(4);

        const claude = providers.get("Claude")!, gpt = providers.get("GPT")!;
        expect(claude.systemPrompt).toContain("SECRET-Claude");
        expect(claude.systemPrompt).toContain("HOW THIS TABLE WORKS");
        // Public speech reaches others; private narration reaches only its player
        expect(gpt.prompts[0]).toContain('Claude: "hello table"');
        expect(gpt.prompts.join("\n")).not.toContain("PRIVATE-NOTE");
        expect(claude.prompts[0]).toContain("PRIVATE-NOTE");
        // Own speech isn't echoed back
        expect(claude.prompts[0]).not.toContain("hello table");
        // Simultaneous votes are revealed afterwards, so GPT's final prompt shows the others' picks but not its own
        expect(gpt.prompts[1]).toContain("Claude picks");
        expect(gpt.prompts[1]).not.toContain("GPT picks");
    });

    it("never shows AI reasoning or other players' secrets to the audience or other players", async () => {
        const { session } = mockSession(threeAIs);
        const audience: GameEvent[] = [], claudeView: GameEvent[] = [], omniscient: GameEvent[] = [];
        session.subscribe({ kind: "audience" }, e => audience.push(e));
        session.subscribe({ kind: "player", playerId: "Claude" }, e => claudeView.push(e));
        session.subscribe({ kind: "omniscient" }, e => omniscient.push(e));
        await session.run();

        const types = (events: GameEvent[]) => new Set(events.map(e => e.type));
        expect(types(audience).has("player.thought")).toBe(false);
        expect(types(audience).has("ai.exchange")).toBe(false);
        expect(types(audience).has("player.briefed")).toBe(false);
        expect(types(claudeView).has("player.thought")).toBe(false);
        expect(claudeView.filter(e => e.type === "player.briefed").map(e => e.data.playerId)).toEqual(["Claude"]);
        expect(types(omniscient).has("player.thought")).toBe(true);
        expect(omniscient.length).toBe(session.events.length);
    });

    it("replays the backlog to late subscribers", async () => {
        const { session } = mockSession(threeAIs);
        await session.run();
        const late: GameEvent[] = [];
        session.subscribe({ kind: "omniscient" }, e => late.push(e));
        expect(late.map(e => e.seq)).toEqual(session.events.map(e => e.seq));
    });

    it("retries an unusable reply once, then falls back and keeps playing", async () => {
        let calls = 0;
        const { session, providers } = mockSession(threeAIs, prompt => {
            calls++;
            return prompt.includes("Pick a player") || prompt.includes("couldn't be used") ? "I refuse to follow the format" : "";
        });
        const record = await session.run();
        expect(record).toBeDefined();
        expect(providers.get("GPT")!.prompts[1]).toContain("Your reply couldn't be used");
        expect(session.events.filter(e => e.type === "error")).toHaveLength(4);
        expect(calls).toBe(8);
    });

    it("waits for a web human and validates their answers", async () => {
        const { session } = mockSession([{ kind: "human" }, { kind: "ai", provider: "openai" }]);
        session.subscribe({ kind: "player", playerId: "Human" }, event => {
            if (event.type !== "decision.requested") return;
            expect(event.data.fields).toBeDefined();
            const bad = session.submitDecision(event.data.decisionId, { TARGET: "Nobody", WHY: "x" });
            expect(bad.ok).toBe(false);
            expect(session.submitDecision(event.data.decisionId, { TARGET: "gpt", WHY: "gut feeling" })).toEqual({ ok: true });
        });
        const record = await session.run();
        expect(record).toBeDefined();
        expect(session.events.some(e => e.type === "vote.cast" && e.data.voterId === "Human" && e.data.choice === "GPT")).toBe(true);
    });

    it("stops when the token budget runs out", async () => {
        const { session } = mockSession(threeAIs, formatResponder(), { tokenBudget: 50 });
        const record = await session.run();
        expect(record).toBeUndefined();
        expect(session.status).toBe("cancelled");
        expect(session.error).toContain("Token budget");
    });

    it("can be cancelled while waiting on a human", async () => {
        const { session } = mockSession([{ kind: "human" }, { kind: "ai", provider: "openai" }]);
        session.subscribe({ kind: "player", playerId: "Human" }, e => { if (e.type === "decision.requested") session.cancel("Host ended the game"); });
        await session.run();
        expect(session.status).toBe("cancelled");
        expect(session.error).toBe("Host ended the game");
    });

    it("rejects a player count outside the game's range", () => {
        expect(() => mockSession([{ kind: "human" }])).toThrow(/needs 2-4 players/);
    });
});

describe("tones and spoken lines", () => {
    const toneGame: GameDefinition<{}> = {
        ...tinyGame,
        id: "tones",
        configFields: () => [],
        parseConfig: () => ({}),
        async run(ctx) {
            await ctx.brief(Object.fromEntries(ctx.players.map(p => [p.id, { prompt: "x", summary: "y" }])));
            for (const p of ctx.players) {
                const v = await ctx.decide(p.id, { kind: "t.say", title: "Say", prompt: "Say something", tone: true, fields: [{ name: "LINE", type: "text", label: "Line" }] });
                ctx.say(p.id, v.LINE, "statement", spokenWith(v));
            }
            ctx.narrate("🌙 Night falls...", { tone: "night" });
            ctx.narrate("Just bookkeeping");
            return { winningTeams: [], winners: [], reason: "done", roles: {} };
        },
    };

    it("asks AI players for a TONE on spoken decisions, maps synonyms, and never retries over it", async () => {
        const replies = ["LINE: hello\nTONE: angry", "LINE: hi\nTONE: whimsical-ish", "LINE: hey"];
        let i = 0;
        const session = new GameSession({
            game: toneGame,
            seats: [{ kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }, { kind: "ai", provider: "google" }],
            createProvider: () => new MockAIProvider(() => replies[i++]),
        });
        await session.run();
        const spoke = session.events.filter(e => e.type === "player.spoke").map(e => e.data.tone);
        expect(spoke).toEqual(["anger", "neutral", "neutral"]);
        expect(i).toBe(3); // no retries
    });

    it("asks AI players for an actor's note (DELIVERY) too, cleans it, and never retries over it", async () => {
        const replies = ['LINE: hello\nTONE: anger\nDELIVERY: "mock outrage."', "LINE: hi\nTONE: playful\nDELIVERY: -", "LINE: hey\nTONE: sad"];
        let i = 0;
        const session = new GameSession({
            game: toneGame,
            seats: [{ kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }, { kind: "ai", provider: "google" }],
            createProvider: () => new MockAIProvider(prompt => {
                expect(prompt).toContain("DELIVERY: <an actor's note");
                return replies[i++];
            }),
        });
        const record = await session.run();
        const spoke = session.events.filter(e => e.type === "player.spoke").map(e => [e.data.tone, e.data.delivery]);
        expect(spoke).toEqual([["anger", "mock outrage"], ["playful", undefined], ["sad", undefined]]);
        expect(i).toBe(3);
        expect(spokenLines(record!.events)[0]).toMatchObject({ tone: "anger", delivery: "mock outrage" });
        expect(cleanDelivery("  (low,   conspiratorial)  ")).toBe("low, conspiratorial");
        expect(cleanDelivery("none")).toBeUndefined();
    });

    it("doesn't ask humans for a tone", async () => {
        const session = new GameSession({
            game: toneGame,
            seats: [{ kind: "human" }, { kind: "ai", provider: "openai" }],
            createProvider: () => new MockAIProvider(formatResponder()),
        });
        session.subscribe({ kind: "player", playerId: "Human" }, e => {
            if (e.type !== "decision.requested") return;
            expect(e.data.fields.map((f: any) => f.name)).toEqual(["LINE"]);
            session.submitDecision(e.data.decisionId, { LINE: "hello" });
        });
        await session.run();
        expect(session.events.find(e => e.type === "player.spoke" && e.data.playerId === "Human")!.data.tone).toBeUndefined();
    });

    it("picks out what is said aloud, by whom, without emoji", async () => {
        const session = new GameSession({
            game: toneGame,
            seats: [{ kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }],
            createProvider: () => new MockAIProvider(formatResponder()),
            voicePool: ["v1", "v2", "v3"],
        });
        const record = await session.run();
        expect(record!.seats.map(s => s.voice)).toEqual(["v1", "v2"]);
        expect(record!.eventSchema).toBe(1);
        const lines = spokenLines(record!.events);
        expect(lines.map(l => l.speakerId)).toEqual(["Claude", "GPT", null]);
        expect(lines[2].text).toBe("🌙 Night falls...");
        expect(speechText(lines[2].text)).toBe("Night falls...");
    });
});

describe("reactions", () => {
    const lines: string[] = [];
    // One player says something naming another; everyone else may react
    const reactGame: GameDefinition<{}> = {
        ...tinyGame,
        id: "react",
        minPlayers: 2, maxPlayers: 6,
        configFields: () => [],
        parseConfig: () => ({}),
        async run(ctx) {
            await ctx.brief(Object.fromEntries(ctx.players.map(p => [p.id, { prompt: "x", summary: "y" }])));
            ctx.phase("day", "Day");
            const [author, , , named] = ctx.players;
            const content = `I think ${named.name} is lying.`;
            ctx.say(author.id, content, "statement");
            await collectReactions(ctx, { authorId: author.id, content, what: "statement", frequency: "always" });
            return { winningTeams: [], winners: [], reason: lines.join(" | "), roles: {} };
        },
    };
    const fiveAIs: SeatConfig[] = ["anthropic", "openai", "google", "anthropic", "openai"].map(provider => ({ kind: "ai" as const, provider: provider as any }));

    it("lets at most a couple of players react, whoever was named first, and lets them stay quiet", async () => {
        for (let seed = 1; seed <= 5; seed++) {
            const prompts = new Map<string, string>();
            const session = new GameSession({
                game: reactGame, seats: fiveAIs, seed,
                createProvider: seat => new MockAIProvider(prompt => {
                    prompts.set(seat.id, prompt);
                    // The second seat never has anything to say
                    return seat.id === "GPT-1" ? "EMOJI: 🙂\nREACTION: -" : "EMOJI: 😮\nREACTION: Oh, come ON.\nTONE: surprise\nDELIVERY: mock outrage";
                }),
            });
            await session.run();
            const asked = [...prompts.keys()];
            expect(asked.length).toBe(MAX_REACTORS);
            expect(asked).toContain("Claude-2"); // named in the line
            const reacted = session.events.filter(e => e.type === "player.reacted");
            expect(reacted.every(e => e.data.playerId !== "GPT-1")).toBe(true);
            for (const e of reacted) expect(e.data).toMatchObject({ text: "Oh, come ON.", tone: "surprise", delivery: "mock outrage", to: "Claude-1" });
            // Phase changes read as headings in the turn recap, not as an empty bullet
            const recap = prompts.get("Claude-2")!;
            expect(recap).toContain("Since your last turn:\n— Day —\n- Claude-1:");
        }
    });
});
