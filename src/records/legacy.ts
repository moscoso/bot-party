import type { GameEvent, GameRecord, Seat } from "../engine";
import { PUBLIC } from "../engine";

/** Shape of records saved before the engine rewrite (Spyfall only) */
interface LegacyRecord {
    gameId: string;
    timestamp: string;
    duration: number;
    config: Record<string, unknown>;
    location: string;
    players: Array<{ id: string; name: string; role: string; isSpy: boolean; provider?: string; mode?: string }>;
    turns: Array<{ asker: string; askerId: string; target: string; targetId: string; question: string; answer: string }>;
    votes: Array<{ votedFor: string; voteCount: number }>;
    winner: "spy" | "civilians";
    endReason: string;
}

export function isLegacyRecord(value: unknown): value is LegacyRecord {
    return !!value && typeof value === "object" && "gameId" in value && !("schema" in value);
}

/** Rebuild an old Spyfall record as a v2 record, synthesizing the events it can */
export function convertLegacyRecord(old: LegacyRecord): GameRecord {
    const events: GameEvent[] = [];
    const push = (type: string, data: Record<string, unknown>, text?: string) =>
        events.push({ seq: events.length + 1, at: 0, type, visibility: PUBLIC, data, ...(text ? { text } : {}) });

    const seats: Seat[] = old.players.map(p => p.name === "You"
        ? { id: p.id, name: p.name, kind: "human" }
        : { id: p.id, name: p.name, kind: "ai", provider: p.provider as Seat["provider"], mode: p.mode as Seat["mode"] });

    push("session.started", {
        sessionId: old.gameId, gameType: "spyfall", gameName: "Spyfall", gameVersion: "legacy", seed: 0, players: seats, config: old.config,
    }, `🎮 Spyfall with ${seats.map(s => s.name).join(", ")}`);
    old.turns.forEach((t, i) => {
        push("phase.started", { phase: "round", label: `Round ${i + 1}`, round: i + 1 }, `\n— Round ${i + 1} —`);
        push("player.spoke", { playerId: t.askerId, text: t.question, style: "question", to: t.targetId }, `❓ ${t.asker} → ${t.target}: "${t.question}"`);
        push("player.spoke", { playerId: t.targetId, text: t.answer, style: "answer", to: t.askerId }, `💬 ${t.target}: "${t.answer}"`);
    });
    if (old.votes.length) {
        const counts = Object.fromEntries(old.votes.map(v => [v.votedFor, v.voteCount]));
        const ranked = Object.values(counts).sort((a, b) => b - a);
        push("vote.tallied", { ballot: "final", title: "Who is the spy?", counts, margin: (ranked[0] ?? 0) - (ranked[1] ?? 0), outcome: "" },
            `📊 ${Object.entries(counts).map(([n, c]) => `${n}: ${c}`).join(", ")}`);
    }
    const roles: GameRecord["outcome"]["roles"] = {};
    for (const p of old.players) {
        const team = p.isSpy ? "spy" : "civilians";
        roles[p.id] = { role: p.isSpy ? "Spy" : p.role, team };
        push("player.revealed", { playerId: p.id, role: roles[p.id].role, team }, `${p.isSpy ? "🕵️" : "👤"} ${p.name}: ${roles[p.id].role}`);
    }
    const winners = old.players.filter(p => (p.isSpy ? "spy" : "civilians") === old.winner).map(p => p.id);
    push("game.ended", { winningTeams: [old.winner], winners, reason: old.endReason },
        `🏆 ${old.winner === "spy" ? "THE SPY WINS" : "CIVILIANS WIN"}! ${old.endReason}`);

    const started = new Date(old.timestamp);
    return {
        schema: 2,
        id: old.gameId,
        gameType: "spyfall",
        gameName: "Spyfall",
        gameVersion: "legacy",
        startedAt: started.toISOString(),
        endedAt: new Date(started.getTime() + old.duration).toISOString(),
        durationMs: old.duration,
        seed: 0,
        config: old.config,
        seats,
        outcome: { winningTeams: [old.winner], winners, reason: old.endReason, roles, tags: { location: old.location } },
        events,
        usage: { total: { calls: 0, inputTokens: 0, outputTokens: 0 }, byPlayer: {} },
        meta: { legacy: true },
    };
}
