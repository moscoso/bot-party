/**
 * The event contract (docs/EVENTS.md) checked against real games: every event every game emits must
 * match the documented envelope and core payloads. Renderers (the web board, a future Unreal client)
 * rely on this, so a game or engine change that breaks it fails here.
 */
import { describe, expect, it } from "vitest";
import { DemoProvider } from "../agent/providers/demo.provider";
import { createCodenames } from "../games/codenames";
import { createOnuw } from "../games/onuw";
import { createSecretHitler } from "../games/secret-hitler";
import { LocationStore, createSpyfall } from "../games/spyfall";
import { EVENT_SCHEMA_VERSION, GameDefinition, GameEvent, GameSession, TONES, spokenLines } from "./index";

type Check = (d: any, e: GameEvent, ids: Set<string>) => void;

const str = (v: unknown) => expect(typeof v).toBe("string");
const num = (v: unknown) => expect(typeof v).toBe("number");
const opt = (v: unknown, check: (v: unknown) => void) => { if (v !== undefined) check(v); };
const player = (ids: Set<string>) => (v: unknown) => expect(ids.has(v as string), `unknown player ${String(v)}`).toBe(true);
const tone = (v: unknown) => expect(TONES).toContain(v);
const oneOf = (values: string[]) => (v: unknown) => expect(values).toContain(v);
const SPEECH_STYLES = ["question", "answer", "statement", "accusation", "defense", "guess", "vote"];

/** Required fields per core event type, as documented in docs/EVENTS.md */
const CORE: Record<string, Check> = {
    "session.started": d => {
        str(d.sessionId); str(d.gameType); str(d.gameName); str(d.gameVersion); num(d.seed);
        expect(d.schemaVersion).toBe(EVENT_SCHEMA_VERSION);
        for (const p of d.players) { str(p.id); str(p.name); oneOf(["ai", "human"])(p.kind); }
        expect(typeof d.config).toBe("object");
    },
    "session.ended": d => oneOf(["finished", "cancelled", "error"])(d.status),
    "phase.started": d => { str(d.phase); str(d.label); opt(d.round, num); opt(d.totalRounds, num); },
    "narration": d => { str(d.text); opt(d.tone, oneOf(["info", "night", "dramatic"])); },
    "player.briefed": (d, e, ids) => { player(ids)(d.playerId); str(d.summary); expect(e.visibility).toEqual({ scope: "players", playerIds: [d.playerId] }); },
    "player.spoke": (d, _e, ids) => { player(ids)(d.playerId); str(d.text); oneOf(SPEECH_STYLES)(d.style); opt(d.to, player(ids)); opt(d.label, str); opt(d.tone, tone); opt(d.delivery, str); },
    "player.thought": (d, e, ids) => { player(ids)(d.playerId); str(d.text); str(d.decision); opt(d.minor, v => expect(v).toBe(true)); expect(e.visibility.scope).toBe("spectators"); },
    "player.reacted": (d, _e, ids) => { player(ids)(d.playerId); str(d.emoji); str(d.text); opt(d.to, player(ids)); opt(d.tone, tone); opt(d.delivery, str); },
    "player.status": (d, _e, ids) => { player(ids)(d.playerId); str(d.label); opt(d.team, str); },
    "player.revealed": (d, _e, ids) => { player(ids)(d.playerId); str(d.role); str(d.team); opt(d.detail, str); },
    "decision.requested": (d, e, ids) => { str(d.decisionId); player(ids)(d.playerId); str(d.kind); str(d.title); expect(e.visibility).toEqual({ scope: "players", playerIds: [d.playerId] }); },
    "decision.resolved": (d, _e, ids) => { str(d.decisionId); player(ids)(d.playerId); str(d.kind); expect(typeof d.values).toBe("object"); oneOf(["ai", "human", "fallback"])(d.source); },
    "vote.cast": (d, _e, ids) => { str(d.ballot); player(ids)(d.voterId); str(d.choice); opt(d.reason, str); opt(d.tone, tone); opt(d.delivery, str); },
    "vote.tallied": d => { str(d.ballot); str(d.title); str(d.outcome); num(d.margin); for (const n of Object.values(d.counts)) num(n); },
    "board.status": d => { for (const entry of d.entries) { str(entry.key); str(entry.label); str(entry.value); } },
    "board.grid": d => { num(d.columns); for (const c of d.cells) { str(c.text); opt(c.color, str); opt(c.revealed, v => expect(typeof v).toBe("boolean")); } },
    "game.ended": (d, _e, ids) => { for (const t of d.winningTeams) str(t); for (const w of d.winners) player(ids)(w); str(d.reason); },
    "ai.created": (d, e, ids) => { player(ids)(d.playerId); str(d.provider); str(d.model); str(d.mode); str(d.systemPrompt); expect(e.visibility.scope).toBe("spectators"); },
    "ai.exchange": (d, e, ids) => { player(ids)(d.playerId); str(d.decision); str(d.prompt); str(d.response); num(d.ms); expect(e.visibility.scope).toBe("spectators"); },
    "error": d => str(d.message),
};

const games: Array<[GameDefinition<any>, Record<string, unknown>, number]> = [
    [createSpyfall(new LocationStore()), { rounds: 8, reactionFrequency: "always" }, 4],
    [createOnuw(), { deck: "chaos", dayRounds: 2, reactionFrequency: "always" }, 6],
    [createCodenames(), { reactionFrequency: "always" }, 6],
    [createSecretHitler(), { reactionFrequency: "always" }, 7],
];

describe("event contract", () => {
    for (const [game, config, players] of games) {
        it(`${game.name} emits only documented events (3 seeds, random players)`, async () => {
            for (const seed of [1, 2, 3]) {
                const session = new GameSession({
                    game, config, seed,
                    seats: Array.from({ length: players }, (_, i) => ({ kind: "ai" as const, provider: (["anthropic", "openai", "google"] as const)[i % 3] })),
                    createProvider: seat => new DemoProvider(seat.provider, 0),
                    voicePool: ["v1", "v2", "v3"],
                });
                await session.run();
                const events = session.events;
                const ids = new Set(session.seats.map(s => s.id));

                expect(events[0].type).toBe("session.started");
                expect(events.at(-1)!.type).toBe("session.ended");
                expect(events.some(e => e.type === "game.ended")).toBe(true);
                events.forEach((e, i) => {
                    expect(e.seq).toBe(i + 1);
                    num(e.at);
                    if (i > 0) expect(e.at).toBeGreaterThanOrEqual(events[i - 1].at);
                    opt(e.text, str);
                    if (e.visibility.scope === "players") for (const id of e.visibility.playerIds) player(ids)(id);
                    else oneOf(["public", "spectators"])(e.visibility.scope);

                    const check = CORE[e.type];
                    if (check) check(e.data, e, ids);
                    else expect(e.type, "game-specific events are namespaced by game id").toMatch(new RegExp(`^${game.id}\\.[a-z-]+$`));
                });

                // Everything spoken has a speaker (or the narrator) and text, and is public
                for (const line of spokenLines(events)) {
                    if (line.speakerId !== null) player(ids)(line.speakerId);
                    expect(line.text.length).toBeGreaterThan(0);
                    expect(events[line.seq - 1].visibility.scope).toBe("public");
                }
                expect(session.seats.every(s => s.voice)).toBe(true);
            }
        }, 30_000);
    }
});
