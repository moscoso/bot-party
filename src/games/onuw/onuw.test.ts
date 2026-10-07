import { describe, expect, it } from "vitest";
import { MockAIProvider, formatResponder } from "../../__tests__/mocks/provider.mock";
import { GameSession, SeatConfig, createRng, nameSeats } from "../../engine";
import {
    NIGHT_ORDER, ROLES, RoleId, buildDeck, createOnuw, deal, determineWinners, effectiveRole, parseCustomDeck, resolveVotes,
} from "./index";

// ------------------------------------------------------------------ pure rules

const roles = (entries: Record<string, RoleId>) => new Map(Object.entries(entries));

describe("vote resolution (official rules)", () => {
    const finals = roles({ A: "villager", B: "werewolf", C: "seer", D: "hunter", E: "tanner" });

    it("nobody dies if no one gets more than one vote", () => {
        const r = resolveVotes(new Map([["A", "B"], ["B", "C"], ["C", "A"]]), finals);
        expect(r.dead).toEqual([]);
    });

    it("everyone tied for the most votes (2+) dies", () => {
        const r = resolveVotes(new Map([["A", "B"], ["C", "B"], ["B", "C"], ["D", "C"], ["E", "A"]]), finals);
        expect(r.dead.sort()).toEqual(["B", "C"]);
    });

    it("a dying Hunter takes their vote target down too", () => {
        const r = resolveVotes(new Map([["A", "D"], ["B", "D"], ["D", "E"], ["C", "A"], ["E", "B"]]), finals);
        expect(r.dead).toEqual(["D", "E"]);
        expect(r.hunterShots).toEqual([{ hunter: "D", target: "E" }]);
    });

    it("a Hunter's shot can chain into another Hunter", () => {
        const twoHunters = roles({ A: "hunter", B: "hunter", C: "villager", D: "werewolf" });
        const r = resolveVotes(new Map([["C", "A"], ["D", "A"], ["A", "B"], ["B", "D"]]), twoHunters);
        expect(r.dead).toEqual(["A", "B", "D"]);
    });
});

describe("win conditions (official rules)", () => {
    const players = ["A", "B", "C", "D"];
    const win = (finals: Record<string, RoleId>, dead: string[]) => determineWinners(players, roles(finals), new Set(dead));

    it("village wins when a werewolf dies, and the werewolf team loses", () => {
        const r = win({ A: "werewolf", B: "minion", C: "seer", D: "villager" }, ["A"]);
        expect(r.winningTeams).toEqual(["village"]);
        expect(r.winners).toEqual(["C", "D"]);
    });

    it("werewolves (and the Minion) win when a villager dies", () => {
        expect(win({ A: "werewolf", B: "minion", C: "seer", D: "villager" }, ["D"]).winners).toEqual(["A", "B"]);
    });

    it("werewolves win if nobody dies", () => {
        expect(win({ A: "werewolf", B: "robber", C: "seer", D: "villager" }, []).winningTeams).toEqual(["werewolf"]);
    });

    it("the Minion dying still counts as a werewolf win", () => {
        expect(win({ A: "werewolf", B: "minion", C: "seer", D: "villager" }, ["B"]).winners).toEqual(["A", "B"]);
    });

    it("with no werewolves among the players, the village wins only if nobody dies", () => {
        expect(win({ A: "villager", B: "robber", C: "seer", D: "drunk" }, []).winningTeams).toEqual(["village"]);
        const r = win({ A: "villager", B: "robber", C: "seer", D: "drunk" }, ["A"]);
        expect(r.winningTeams).toEqual([]);
        expect(r.reason).toMatch(/nobody wins/i);
    });

    it("with no werewolves, the Minion wins if someone else dies", () => {
        expect(win({ A: "minion", B: "robber", C: "seer", D: "villager" }, ["D"]).winners).toEqual(["A"]);
        expect(win({ A: "minion", B: "robber", C: "seer", D: "villager" }, ["A"]).winningTeams).toEqual([]);
    });

    it("the Tanner wins by dying, which blocks a werewolf win", () => {
        const r = win({ A: "werewolf", B: "tanner", C: "seer", D: "villager" }, ["B"]);
        expect(r.winningTeams).toEqual(["tanner"]);
        expect(r.winners).toEqual(["B"]);
    });

    it("if the Tanner and a werewolf both die, the Tanner and the village win", () => {
        const r = win({ A: "werewolf", B: "tanner", C: "seer", D: "villager" }, ["A", "B"]);
        expect(r.winningTeams.sort()).toEqual(["tanner", "village"]);
        expect(r.winners).toEqual(["B", "C", "D"]);
    });

    it("a living Tanner never wins", () => {
        expect(win({ A: "werewolf", B: "tanner", C: "seer", D: "villager" }, ["A"]).winners).not.toContain("B");
    });

    it("the Doppelgänger card counts as whatever it copied", () => {
        expect(effectiveRole({ id: 0, role: "doppelganger", copied: "werewolf" })).toBe("werewolf");
        expect(effectiveRole({ id: 0, role: "doppelganger" })).toBe("doppelganger");
    });
});

describe("decks", () => {
    it("builds players + 3 cards for every supported table size, with Masons in pairs", () => {
        for (let n = 3; n <= 10; n++) {
            for (const preset of ["recommended", "beginner", "chaos"] as const) {
                const deck = buildDeck(preset, n);
                expect(deck).toHaveLength(n + 3);
                expect([0, 2]).toContain(deck.filter(r => r === "mason").length);
                expect(deck.filter(r => r === "werewolf")).toHaveLength(2);
            }
        }
        expect(buildDeck("chaos", 5)).toContain("doppelganger");
    });

    it("parses custom decks and rejects impossible ones", () => {
        expect(parseCustomDeck("2x werewolf, seer, robber, Troublemaker, doppelgänger", 3).sort())
            .toEqual(["doppelganger", "robber", "seer", "troublemaker", "werewolf", "werewolf"]);
        expect(parseCustomDeck("werewolf x2, seer, robber, villager, villager", 3)).toHaveLength(6);
        expect(() => parseCustomDeck("werewolf, seer", 3)).toThrow(/exactly 6/);
        expect(() => parseCustomDeck("seer, robber, villager, villager, villager, drunk", 3)).toThrow(/Werewolf/);
        expect(() => parseCustomDeck("werewolf, seer, seer, robber, villager, villager", 3)).toThrow(/Only one Seer/);
        expect(() => parseCustomDeck("werewolf, wizard, seer, robber, villager, villager", 3)).toThrow(/Unknown role/);
    });
});

// ------------------------------------------------------------------ full games with scripted bots

type Pick = (self: string, field: string, options: string[], prompt: string, dealt: Map<string, RoleId>) => string | undefined;

const SEATS: SeatConfig[] = [
    { kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }, { kind: "ai", provider: "google" },
    { kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" },
];

/** Find a seed whose deal satisfies a condition (the game deals with the session's first RNG draws) */
function seedWhere(seats: SeatConfig[], deck: RoleId[], ok: (dealt: Map<string, RoleId>, center: RoleId[]) => boolean): number {
    const ids = nameSeats(seats).map(s => s.id);
    for (let seed = 1; seed < 5000; seed++) {
        const table = deal(deck, ids, createRng(seed));
        if (ok(new Map([...table.seats].map(([id, c]) => [id, c.role])), table.center.map(c => c.role))) return seed;
    }
    throw new Error("No seed found");
}

function play(seats: SeatConfig[], config: Record<string, unknown>, seed: number, pick: Pick = () => undefined) {
    const providers = new Map<string, MockAIProvider>();
    const dealt = new Map<string, RoleId>();
    const session = new GameSession({
        game: createOnuw(), seats, config, seed,
        createProvider: seat => {
            const provider = new MockAIProvider(formatResponder((field, options, prompt) =>
                pick(seat.id, field, options, prompt, dealt) ?? options[0]));
            providers.set(seat.id, provider);
            return provider;
        },
    });
    // Scripted bots may "cheat" and know the whole deal, read from each AI's system prompt
    session.subscribe({ kind: "omniscient" }, event => {
        if (event.type !== "ai.created") return;
        const name = (event.data.systemPrompt as string).match(/THE CARD YOU WERE DEALT: \S+ (.+)/)?.[1];
        const role = (Object.keys(ROLES) as RoleId[]).find(r => ROLES[r].name === name?.trim());
        if (role) dealt.set(event.data.playerId, role);
    });
    return { session, providers, dealt };
}

const holderOf = (dealt: Map<string, RoleId>, role: RoleId) => [...dealt].find(([, r]) => r === role)?.[0];
const finals = (session: GameSession) => session.events.find(e => e.type === "onuw.result")!.data.final as Record<string, RoleId>;

describe("One Night Ultimate Werewolf games", () => {
    it("plays a full recommended game: night in order, discussion, one vote, cards up", async () => {
        const deck = buildDeck("recommended", 5);
        const { session } = play(SEATS, { dayRounds: 2, reactionFrequency: "never" }, 3);
        const record = await session.run();
        expect(session.status).toBe("finished");
        expect(deck).toHaveLength(8);

        const nightCalls = session.events.filter(e => e.type === "narration" && /wake up\.\.\.$/.test(e.data.text)).map(e => e.data.text as string);
        const calledRoles = NIGHT_ORDER.filter(r => deck.includes(r));
        expect(nightCalls).toHaveLength(calledRoles.length);
        calledRoles.forEach((r, i) => expect(nightCalls[i]).toContain(r === "werewolf" ? "Werewolves" : ROLES[r].name));

        expect(session.events.filter(e => e.type === "player.spoke")).toHaveLength(10);
        expect(session.events.filter(e => e.type === "vote.cast")).toHaveLength(5);
        expect(session.events.filter(e => e.type === "player.revealed")).toHaveLength(5);
        expect(Object.keys(record!.outcome.roles)).toHaveLength(5);
    });

    it("keeps statements punchy by default, can switch back to full length, and knows who a statement is aimed at", async () => {
        // Everyone talks to someone in particular
        const punchy = play(SEATS, { dayRounds: 1, reactionFrequency: "never" }, 3,
            (_self, field, options) => (field === "TALKING_TO" ? options.find(o => o !== "everyone") : undefined));
        await punchy.session.run();
        const statementPrompt = [...punchy.providers.values()][0].prompts.find(p => p.includes("STATEMENT:"))!;
        expect(statementPrompt).toContain("STATEMENT: <what you say out loud (max 35 words)>");
        expect(statementPrompt).toContain("Make ONE sharp point");
        expect(statementPrompt).toMatch(/TALKING_TO: <one of: everyone \| /);
        const spoke = punchy.session.events.filter(e => e.type === "player.spoke");
        expect(spoke.every(e => typeof e.data.to === "string" && e.data.to !== e.data.playerId)).toBe(true);

        const full = play(SEATS, { dayRounds: 1, reactionFrequency: "never", speechLength: "full" }, 3);
        await full.session.run();
        const fullPrompt = [...full.providers.values()][0].prompts.find(p => p.includes("STATEMENT:"))!;
        expect(fullPrompt).toContain("(max 60 words)");
        expect(fullPrompt).not.toContain("Make ONE sharp point");
        // "everyone" means no one in particular
        expect(full.session.events.filter(e => e.type === "player.spoke").every(e => e.data.to === undefined)).toBe(true);
    });

    it("calls roles whose cards are in the center, so the calls reveal nothing", async () => {
        const deck: RoleId[] = ["werewolf", "werewolf", "seer", "robber", "troublemaker", "insomniac", "villager", "villager"];
        const seed = seedWhere(SEATS, deck, (_d, center) => center.includes("insomniac"));
        const { session } = play(SEATS, { deck: "custom", customDeck: deck.join(","), dayRounds: 1, reactionFrequency: "never" }, seed);
        await session.run();
        expect(session.events.some(e => e.type === "narration" && e.data.text.includes("Insomniac, wake up"))).toBe(true);
        expect(session.events.some(e => e.type === "onuw.info" && e.data.text.includes("checked your card"))).toBe(false);
    });

    it("the Robber who steals a Werewolf becomes one, and the robbed player becomes the Robber", async () => {
        const deck: RoleId[] = ["werewolf", "werewolf", "robber", "seer", "villager", "villager", "troublemaker", "villager"];
        const seed = seedWhere(SEATS, deck, (d, center) => [...d.values()].filter(r => r === "werewolf").length === 1 && [...d.values()].includes("robber") && !center.includes("troublemaker"));
        const { session } = play(SEATS, { deck: "custom", customDeck: deck.join(","), dayRounds: 1, reactionFrequency: "never" }, seed, (self, field, options, _p, dealt) => {
            if (field === "TARGET" && dealt.get(self) === "robber") return holderOf(dealt, "werewolf");
            if (field === "FIRST" || field === "SECOND") return "nobody";
        });
        await session.run();
        const f = finals(session);
        const robber = [...session.events.filter(e => e.type === "onuw.info" && e.data.text.includes("swapped cards with"))][0];
        expect(robber.data.text).toContain("You are now the Werewolf");
        const robberId = robber.data.playerId as string;
        const victim = Object.keys(f).find(id => f[id] === "robber");
        expect(f[robberId]).toBe("werewolf");
        expect(victim).toBeDefined();
        // Only the robber learned about the swap
        expect(robber.visibility).toEqual({ scope: "players", playerIds: [robberId] });
    });

    it("night info stays private: other players never hear the Seer's look", async () => {
        const deck: RoleId[] = ["werewolf", "werewolf", "seer", "robber", "troublemaker", "villager", "villager", "villager"];
        const seed = seedWhere(SEATS, deck, d => [...d.values()].includes("seer"));
        const { session, providers } = play(SEATS, { deck: "custom", customDeck: deck.join(","), dayRounds: 1, reactionFrequency: "never" }, seed);
        await session.run();
        const look = session.events.find(e => e.type === "onuw.info" && e.data.text.startsWith("You looked at"))!;
        for (const [id, provider] of providers) {
            const heard = provider.prompts.join("\n");
            if (id === look.data.playerId) expect(heard).toContain(look.data.text);
            else expect(heard).not.toContain(look.data.text);
        }
    });

    it("the Doppelgänger copies a role and acts before that role's own turn", async () => {
        const deck: RoleId[] = ["doppelganger", "werewolf", "werewolf", "troublemaker", "seer", "villager", "villager", "villager"];
        const seed = seedWhere(SEATS, deck, d => [...d.values()].includes("doppelganger") && [...d.values()].includes("troublemaker"));
        const { session } = play(SEATS, { deck: "custom", customDeck: deck.join(","), dayRounds: 1, reactionFrequency: "never" }, seed, (self, field, options, _p, dealt) => {
            if (field === "TARGET" && dealt.get(self) === "doppelganger") return holderOf(dealt, "troublemaker");
            if ((field === "FIRST" || field === "SECOND")) {
                const choices = options.filter(o => o !== "nobody");
                return field === "FIRST" ? choices[0] : choices[1];
            }
        });
        await session.run();
        const night = session.events.filter(e => e.type === "onuw.night").map(e => e.data.text as string);
        const copy = night.findIndex(t => t.includes("copies") && t.includes("Troublemaker"));
        const doppelSwap = night.findIndex(t => t.startsWith("🃏 Doppel-Troublemaker"));
        const realSwap = night.findIndex(t => t.startsWith("🃏 Troublemaker"));
        expect(copy).toBeGreaterThanOrEqual(0);
        expect(doppelSwap).toBe(copy + 1);
        expect(realSwap).toBeGreaterThan(doppelSwap);
    });

    it("a lone werewolf may peek at a center card", async () => {
        const deck: RoleId[] = ["werewolf", "werewolf", "seer", "robber", "troublemaker", "villager", "villager", "villager"];
        const seed = seedWhere(SEATS, deck, d => [...d.values()].filter(r => r === "werewolf").length === 1);
        const { session } = play(SEATS, { deck: "custom", customDeck: deck.join(","), dayRounds: 1, reactionFrequency: "never" }, seed);
        await session.run();
        const infos = session.events.filter(e => e.type === "onuw.info").map(e => e.data.text as string);
        expect(infos.some(t => t.includes("only werewolf awake"))).toBe(true);
        expect(infos.some(t => t.startsWith("You looked at center card 1"))).toBe(true);
    });

    it("the village wins when everyone votes out the werewolf", async () => {
        const deck: RoleId[] = ["werewolf", "werewolf", "seer", "villager", "villager", "villager", "villager", "villager"];
        const seed = seedWhere(SEATS, deck, d => [...d.values()].filter(r => r === "werewolf").length === 1);
        const { session } = play(SEATS, { deck: "custom", customDeck: deck.join(","), dayRounds: 1, reactionFrequency: "never" }, seed, (self, field, options, _p, dealt) => {
            const wolf = holderOf(dealt, "werewolf");
            if (field === "VOTE") return self === wolf ? options[0] : wolf;
        });
        const record = await session.run();
        expect(record!.outcome.winningTeams).toEqual(["village"]);
        expect(session.events.find(e => e.type === "onuw.result")!.data.dead).toHaveLength(1);
    });

    it("an Insomniac whose card was swapped learns about it at dawn", async () => {
        const deck: RoleId[] = ["werewolf", "werewolf", "insomniac", "troublemaker", "villager", "villager", "villager", "seer"];
        const seed = seedWhere(SEATS, deck, d => [...d.values()].includes("insomniac") && [...d.values()].includes("troublemaker"));
        const { session } = play(SEATS, { deck: "custom", customDeck: deck.join(","), dayRounds: 1, reactionFrequency: "never" }, seed, (self, field, options, _p, dealt) => {
            if (field === "FIRST") return holderOf(dealt, "insomniac");
            if (field === "SECOND") return options.find(o => o !== "nobody" && o !== holderOf(dealt, "insomniac"));
        });
        await session.run();
        expect(session.events.some(e => e.type === "onuw.info" && /checked your card: it's now the/.test(e.data.text))).toBe(true);
    });

    it("rejects tables outside 3-10 players and bad custom decks", () => {
        expect(() => play(SEATS.slice(0, 2), {}, 1)).toThrow(/3-10 players/);
        expect(() => play(SEATS, { deck: "custom", customDeck: "werewolf, seer" }, 1)).toThrow(/exactly 8/);
    });
});

describe("ONUW highlight moments", () => {
    const record = (events: any[], result: any): any => ({
        seats: ["A", "B", "C", "D"].map(id => ({ id, name: id, kind: "ai" })),
        events: [...events, { seq: 99, type: "onuw.result", data: result }],
    });
    const base = { dealt: { A: "seer", B: "werewolf", C: "robber", D: "tanner" }, hunterShots: [], claims: {}, wolvesInPlay: 1 };

    it("flags contested one-of-a-kind claims and caught werewolves", () => {
        const moments = createOnuw().findMoments!(record(
            [{ seq: 1, type: "onuw.claim", data: { playerId: "A", role: "Seer" } }, { seq: 2, type: "onuw.claim", data: { playerId: "B", role: "Seer" } },
             { seq: 3, type: "onuw.claim", data: { playerId: "C", role: "Villager" } }, { seq: 4, type: "onuw.claim", data: { playerId: "D", role: "Villager" } }],
            { ...base, final: { A: "seer", B: "werewolf", C: "robber", D: "tanner" }, dead: ["B"], winningTeams: ["village"] }));
        const titles = moments.map(m => m.title);
        expect(titles).toContain("Contested claim");
        expect(titles.filter(t => t === "Contested claim")).toHaveLength(1);
        expect(titles).toContain("Werewolf caught");
    });

    it("flags a Tanner win and a werewolf's successful bluff", () => {
        const tanner = createOnuw().findMoments!(record([], { ...base, final: base.dealt, dead: ["D"], winningTeams: ["tanner"] }));
        expect(tanner.map(m => m.title)).toContain("The Tanner gets their wish");
        const bluff = createOnuw().findMoments!(record([], { ...base, final: base.dealt, claims: { B: "Seer" }, dead: ["C"], winningTeams: ["werewolf"] }));
        expect(bluff.map(m => m.detail)).toContain("B claimed Seer and survived as a Werewolf");
    });
});
