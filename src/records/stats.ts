import type { GameRecord, Seat } from "../engine";
import { estimateCost } from "./pricing";

/** Wilson score interval: a win rate's plausible range given how few games there are */
export function wilson(wins: number, games: number, z = 1.96): [number, number] {
    if (games === 0) return [0, 0];
    const p = wins / games;
    const denom = 1 + (z * z) / games;
    const center = (p + (z * z) / (2 * games)) / denom;
    const half = (z * Math.sqrt((p * (1 - p)) / games + (z * z) / (4 * games * games))) / denom;
    return [Math.max(0, center - half), Math.min(1, center + half)];
}

export type LeaderboardBy = "model" | "provider" | "personality" | "team" | "role";

export interface LeaderRow {
    key: string;
    games: number;
    wins: number;
    winRate: number;
    /** 95% interval for the win rate */
    low: number;
    high: number;
}

function keyFor(seat: Seat, record: GameRecord, by: LeaderboardBy): string {
    if (seat.kind === "human" && (by === "model" || by === "provider" || by === "personality")) return "human";
    switch (by) {
        case "model": return seat.model ?? seat.provider ?? "unknown";
        case "provider": return seat.provider ?? "unknown";
        case "personality": return seat.personality ?? "neutral";
        case "team": return record.outcome.roles[seat.id]?.team ?? "unknown";
        case "role": return record.outcome.roles[seat.id]?.role ?? "unknown";
    }
}

/** Win rates per model/provider/personality/team/role, counting each seat a player filled */
export function leaderboard(records: GameRecord[], by: LeaderboardBy): LeaderRow[] {
    const rows = new Map<string, { games: number; wins: number }>();
    for (const record of records) {
        for (const seat of record.seats) {
            const key = keyFor(seat, record, by);
            const row = rows.get(key) ?? { games: 0, wins: 0 };
            row.games++;
            if (record.outcome.winners.includes(seat.id)) row.wins++;
            rows.set(key, row);
        }
    }
    return [...rows].map(([key, { games, wins }]) => {
        const [low, high] = wilson(wins, games);
        return { key, games, wins, winRate: wins / games, low, high };
    }).sort((a, b) => b.low - a.low || b.games - a.games);
}

export interface BalanceRow {
    value: string;
    games: number;
    /** Wins per team in games with this setup */
    wins: Record<string, number>;
    /** True when one team wins far more often than another, with enough games to say so */
    flagged: boolean;
}

export interface BalanceReport {
    games: number;
    /** How often each team wins overall */
    teams: Array<LeaderRow>;
    /** Per setup tag (e.g. location, deck): how each value plays out */
    tags: Record<string, BalanceRow[]>;
}

const FLAG_MIN_GAMES = 5;

export function balanceReport(records: GameRecord[]): BalanceReport {
    const teamNames = new Set<string>();
    for (const r of records) for (const role of Object.values(r.outcome.roles)) teamNames.add(role.team);

    const teams = [...teamNames].map(team => {
        const games = records.filter(r => Object.values(r.outcome.roles).some(role => role.team === team));
        const wins = games.filter(r => r.outcome.winningTeams.includes(team)).length;
        const [low, high] = wilson(wins, games.length);
        return { key: team, games: games.length, wins, winRate: games.length ? wins / games.length : 0, low, high };
    });

    const tags: Record<string, Map<string, BalanceRow>> = {};
    for (const r of records) {
        for (const [tag, value] of Object.entries(r.outcome.tags ?? {})) {
            const rows = (tags[tag] ??= new Map());
            const row = rows.get(value) ?? { value, games: 0, wins: {}, flagged: false };
            row.games++;
            for (const team of r.outcome.winningTeams) row.wins[team] = (row.wins[team] ?? 0) + 1;
            rows.set(value, row);
        }
    }
    const result: Record<string, BalanceRow[]> = {};
    for (const [tag, rows] of Object.entries(tags)) {
        result[tag] = [...rows.values()].map(row => {
            const rates = [...teamNames].map(t => (row.wins[t] ?? 0) / row.games);
            const skew = Math.max(...rates) - Math.min(...rates);
            return { ...row, flagged: row.games >= FLAG_MIN_GAMES && skew >= 0.6 };
        }).sort((a, b) => b.games - a.games);
    }
    return { games: records.length, teams: teams.sort((a, b) => b.games - a.games), tags: result };
}

export interface Overview {
    games: number;
    byGame: Record<string, { name: string; games: number; avgDurationMs: number; avgDrama: number }>;
    tokens: number;
    costUsd: number;
}

export function overview(records: GameRecord[]): Overview {
    const byGame: Overview["byGame"] = {};
    let tokens = 0, costUsd = 0;
    for (const r of records) {
        const g = (byGame[r.gameType] ??= { name: r.gameName, games: 0, avgDurationMs: 0, avgDrama: 0 });
        g.games++;
        g.avgDurationMs += (r.durationMs - g.avgDurationMs) / g.games;
        g.avgDrama += ((r.drama?.score ?? 0) - g.avgDrama) / g.games;
        const cost = estimateCost(r);
        tokens += cost.tokens;
        costUsd += cost.usd;
    }
    return { games: records.length, byGame, tokens, costUsd };
}
