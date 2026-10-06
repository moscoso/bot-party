import type { AIProvider } from "../agent/providers/types";
import { hasAPIKey, isProviderType } from "../agent/providers";
import type { PersonalityStore } from "../content/personalities";
import { GameSession, Seat, SeatConfig, SessionStatus, TokenUsage } from "../engine";
import type { GameRegistry } from "../games/registry";
import { RecordStore, estimateCost } from "../records";
import { HttpError } from "./http";

export interface CreateSessionRequest {
    gameType: string;
    seats: SeatConfig[];
    config?: Record<string, unknown>;
    seed?: number;
    tokenBudget?: number;
    /** Whose voices the seats get ("qwen" or "elevenlabs"; default: the server's) */
    voiceProvider?: string;
}

export interface SessionInfo {
    id: string;
    gameType: string;
    gameName: string;
    status: SessionStatus;
    seats: Seat[];
    startedAt?: string;
    error?: string;
    events: number;
    usage: TokenUsage;
    costUsd: number;
    /** Models in this game with no known price (left out of costUsd) */
    unpriced: string[];
    recordId?: string;
}

/** Runs many games at once, each with its own event stream, and saves finished ones */
export class SessionManager {
    private sessions = new Map<string, { session: GameSession; recordId?: string }>();

    constructor(private readonly deps: {
        registry: GameRegistry;
        records: RecordStore;
        personalities: PersonalityStore;
        maxRunning?: number;
        /** Keep this many finished sessions in memory for late viewers */
        keepFinished?: number;
        createProvider?: (seat: Seat) => AIProvider | undefined;
        /** Voices handed to seats in order (for a voice provider), stored in the replay */
        voicePool?: (provider?: string) => string[];
    }) {}

    create(request: CreateSessionRequest): GameSession {
        const game = this.deps.registry.get(request.gameType);
        if (!game) throw new HttpError(404, `Unknown game "${request.gameType}"`);
        if (!Array.isArray(request.seats)) throw new HttpError(400, "seats must be a list");

        const seats = request.seats.map((seat, i): SeatConfig => {
            const name = typeof seat?.name === "string" && seat.name.trim() ? seat.name.trim().slice(0, 24) : undefined;
            // A voice picked for the seat; seats without one get the next voice from the pool
            const voice = typeof seat?.voice === "string" && /^\w{1,40}$/.test(seat.voice) ? seat.voice : undefined;
            if (seat?.kind === "human") return { kind: "human", name, voice };
            if (seat?.kind !== "ai" || !isProviderType(seat.provider)) throw new HttpError(400, `Seat ${i + 1} needs kind "human" or "ai" with a known provider`);
            if (!this.deps.createProvider && !hasAPIKey(seat.provider)) throw new HttpError(400, `Seat ${i + 1}: no API key configured for ${seat.provider}`);
            const personality = seat.personality && this.deps.personalities.has(seat.personality) ? seat.personality : "neutral";
            return { kind: "ai", provider: seat.provider, mode: seat.mode === "stateful" ? "stateful" : "stateless", model: seat.model || undefined, personality, name, voice };
        });

        const running = [...this.sessions.values()].filter(s => s.session.status === "running").length;
        if (running >= (this.deps.maxRunning ?? 3)) throw new HttpError(429, "Too many games running at once - wait for one to finish or stop one");

        const budget = Number(request.tokenBudget);
        const session = new GameSession({
            game,
            seats,
            config: request.config ?? {},
            seed: Number.isInteger(request.seed) ? request.seed : undefined,
            tokenBudget: Number.isFinite(budget) && budget > 0 ? budget : undefined,
            humans: "remote",
            getPersonality: id => this.deps.personalities.get(id),
            createProvider: this.deps.createProvider,
            voicePool: this.deps.voicePool?.(request.voiceProvider),
        });
        const entry: { session: GameSession; recordId?: string } = { session };
        this.sessions.set(session.id, entry);

        void session.run()
            .then(record => {
                if (record) entry.recordId = this.deps.records.save(record).id;
            })
            .catch(err => console.error(`Session ${session.id} crashed:`, err))
            .finally(() => this.prune());
        return session;
    }

    get(id: string): GameSession {
        const entry = this.sessions.get(id);
        if (!entry) throw new HttpError(404, "No such game session");
        return entry.session;
    }

    info(id: string): SessionInfo {
        const entry = this.sessions.get(id);
        if (!entry) throw new HttpError(404, "No such game session");
        const { session } = entry;
        const usage = session.usage();
        const startedAt = session.startedAt ? new Date(session.startedAt).toISOString() : undefined;
        const cost = estimateCost({ seats: session.seats, usage, startedAt });
        return {
            id: session.id,
            gameType: session.game.id,
            gameName: session.game.name,
            status: session.status,
            seats: session.seats,
            startedAt,
            error: session.error,
            events: session.events.length,
            usage: usage.total,
            costUsd: cost.usd,
            unpriced: cost.unpriced,
            recordId: entry.recordId,
        };
    }

    list(): SessionInfo[] {
        return [...this.sessions.keys()].map(id => this.info(id)).reverse();
    }

    /** Drop the oldest finished sessions from memory (their records stay on disk) */
    private prune(): void {
        const finished = [...this.sessions].filter(([, e]) => e.session.status !== "running" && e.session.status !== "pending");
        const extra = finished.length - (this.deps.keepFinished ?? 20);
        for (const [id] of finished.slice(0, Math.max(0, extra))) this.sessions.delete(id);
    }
}
