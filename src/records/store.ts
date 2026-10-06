import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GameDefinition, GameRecord, Seat } from "../engine";
import { scoreDrama } from "./drama";
import { convertLegacyRecord, isLegacyRecord } from "./legacy";
import { estimateCost } from "./pricing";

export interface ReplayPlayer {
    id: string;
    name: string;
    kind: Seat["kind"];
    provider?: string;
    model?: string;
    personality?: string;
    role?: string;
    team?: string;
    won: boolean;
}

export interface ReplaySummary {
    id: string;
    gameType: string;
    gameName: string;
    gameVersion: string;
    startedAt: string;
    durationMs: number;
    players: ReplayPlayer[];
    winningTeams: string[];
    reason: string;
    tags: Record<string, string>;
    drama: number;
    highlights: string[];
    rating: number;
    favorite: boolean;
    userTags: string[];
    hasRecap: boolean;
    legacy: boolean;
    tokens: number;
    costUsd: number;
    /** Models with no known price (left out of costUsd) */
    unpriced: string[];
}

export interface ReplayQuery {
    game?: string;
    provider?: string;
    model?: string;
    /** Winning team */
    winner?: string;
    /** Free text: player names, models, tags, reason */
    q?: string;
    favorite?: boolean;
    sort?: "recent" | "drama" | "rating" | "duration";
    limit?: number;
}

/** Finished games on disk, one JSON file each. Old Spyfall records are converted when read. */
export class RecordStore {
    private cache = new Map<string, { mtime: number; record: GameRecord }>();

    constructor(
        private readonly dir: string,
        private readonly games: (gameType: string) => GameDefinition<any> | undefined = () => undefined,
    ) {
        mkdirSync(dir, { recursive: true });
    }

    private path(id: string): string {
        if (!/^[\w.-]+$/.test(id)) throw new Error("Invalid record ID");
        return join(this.dir, `${id}.json`);
    }

    save(record: GameRecord): GameRecord {
        record.drama = scoreDrama(record, this.games(record.gameType));
        writeFileSync(this.path(record.id), JSON.stringify(record));
        this.cache.delete(record.id);
        return record;
    }

    get(id: string): GameRecord | undefined {
        let file: string;
        try { file = this.path(id); } catch { return undefined; }
        if (!existsSync(file)) return undefined;
        const mtime = statSync(file).mtimeMs;
        const cached = this.cache.get(id);
        if (cached && cached.mtime === mtime) return cached.record;

        let record: GameRecord;
        try {
            const raw = JSON.parse(readFileSync(file, "utf8"));
            record = isLegacyRecord(raw) ? convertLegacyRecord(raw) : raw;
        } catch {
            return undefined;
        }
        record.drama ??= scoreDrama(record, this.games(record.gameType));
        this.cache.set(id, { mtime, record });
        return record;
    }

    all(): GameRecord[] {
        const ids = readdirSync(this.dir).filter(f => f.endsWith(".json")).map(f => f.slice(0, -5));
        return ids
            .map(id => this.get(id))
            .filter((r): r is GameRecord => !!r)
            .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    }

    /** Change a record (ratings, recap) and write it back. Legacy records are saved in the new format. */
    update(id: string, mutate: (record: GameRecord) => void): GameRecord | undefined {
        const record = this.get(id);
        if (!record) return undefined;
        mutate(record);
        writeFileSync(this.path(id), JSON.stringify(record));
        this.cache.delete(id);
        return record;
    }

    summarize(record: GameRecord): ReplaySummary {
        const cost = estimateCost(record);
        return {
            id: record.id,
            gameType: record.gameType,
            gameName: record.gameName,
            gameVersion: record.gameVersion,
            startedAt: record.startedAt,
            durationMs: record.durationMs,
            players: record.seats.map(s => ({
                id: s.id, name: s.name, kind: s.kind, provider: s.provider, model: s.model, personality: s.personality,
                role: record.outcome.roles[s.id]?.role, team: record.outcome.roles[s.id]?.team,
                won: record.outcome.winners.includes(s.id),
            })),
            winningTeams: record.outcome.winningTeams,
            reason: record.outcome.reason,
            tags: record.outcome.tags ?? {},
            drama: record.drama?.score ?? 0,
            highlights: (record.drama?.moments ?? []).slice(0, 3).map(m => m.title),
            rating: record.meta?.rating ?? 0,
            favorite: !!record.meta?.favorite,
            userTags: record.meta?.tags ?? [],
            hasRecap: !!record.recap,
            legacy: !!record.meta?.legacy,
            tokens: cost.tokens,
            costUsd: cost.usd,
            unpriced: cost.unpriced,
        };
    }

    query(query: ReplayQuery = {}): ReplaySummary[] {
        const q = query.q?.trim().toLowerCase();
        let rows = this.all().map(r => this.summarize(r)).filter(r =>
            (!query.game || r.gameType === query.game) &&
            (!query.provider || r.players.some(p => p.provider === query.provider)) &&
            (!query.model || r.players.some(p => p.model === query.model)) &&
            (!query.winner || r.winningTeams.includes(query.winner)) &&
            (!query.favorite || r.favorite) &&
            (!q || [r.gameName, r.reason, ...r.players.flatMap(p => [p.name, p.model, p.role]), ...Object.values(r.tags), ...r.userTags, ...r.highlights]
                .some(text => text?.toLowerCase().includes(q))));

        const sorters: Record<string, (a: ReplaySummary, b: ReplaySummary) => number> = {
            recent: (a, b) => b.startedAt.localeCompare(a.startedAt),
            drama: (a, b) => b.drama - a.drama || b.startedAt.localeCompare(a.startedAt),
            rating: (a, b) => b.rating - a.rating || Number(b.favorite) - Number(a.favorite) || b.drama - a.drama,
            duration: (a, b) => b.durationMs - a.durationMs,
        };
        rows = rows.sort(sorters[query.sort ?? "recent"]);
        return query.limit ? rows.slice(0, query.limit) : rows;
    }
}
