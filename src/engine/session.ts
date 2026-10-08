import { randomUUID } from "node:crypto";
import type { Interface as ReadlineInterface } from "node:readline/promises";
import { Agent } from "../agent/agent";
import type { AIProvider } from "../agent/providers/types";
import { getProviderDisplayName } from "../agent/providers";
import {
    AIController, AIExchange, ConsoleHumanController, DecisionRequest, PlayerController, RemoteHumanController, SessionAbortedError,
} from "./controllers";
import type { DecisionSpec, DecisionValues } from "./decisions";
import type { EmitOptions, GameContext, GameDefinition, PlayerBrief } from "./game";
import { Personality, applyPersonalityToPrompt, getPersonalityById } from "./personalities";
import { Rng, createRng, randomSeed } from "./rng";
import { DELIVERY_FIELD, TONE_FIELD, cleanDelivery, isTone } from "./tones";
import {
    EVENT_SCHEMA_VERSION, GameEvent, GameOutcome, GameRecord, PUBLIC, PlayerId, SPECTATORS, Seat, SeatConfig, SessionStatus, SpeechStyle,
    TokenUsage, Viewer, Visibility, canSee, only,
} from "./types";

export interface SessionOptions {
    game: GameDefinition<any>;
    seats: SeatConfig[];
    config?: Record<string, unknown>;
    seed?: number;
    id?: string;
    /** How human seats answer: from the web ("remote", default) or a terminal */
    humans?: "remote" | { console: ReadlineInterface };
    /** Stop the game when AI players have used this many tokens in total */
    tokenBudget?: number;
    /** Supply a provider for an AI seat (tests, custom backends). Return undefined to use the real one. */
    createProvider?: (seat: Seat) => AIProvider | undefined;
    getPersonality?: (id: string) => Personality;
    /** Voice IDs handed out to seats in order, so every viewer and renderer uses the same voice per player */
    voicePool?: string[];
}

type Listener = { viewer: Viewer; send: (event: GameEvent) => void };

/** Appended to every AI system prompt, whatever the game */
const TABLE_PROTOCOL = `
HOW THIS TABLE WORKS:
- You're one of several players (AI models and maybe humans) at a party game table.
- Each message you get starts with what happened since your last turn, then one decision to make.
- Always reply in the exact line format requested. Your PLAN line stays private (write it the way you'd mutter your plan to yourself, not as notes); the game says what else is shared.
- Stay in character as a player. Keep public lines punchy and human - no corporate speak.
- Your spoken lines are performed out loud, with your face and voice:
  - TONE is the emotion behind the line. Match the moment instead of defaulting to confident: accused or cornered -> anger or fear; catching someone out -> surprise or disgust; bluffing -> confident or playful; teasing -> playful; things going your way -> happy or excited; losing -> sad; unimpressed -> bored; genuinely lost -> confused. Neutral is for plain facts.
  - DELIVERY is an actor's note for your voice, a few words: "mock outrage", "low and conspiratorial", "dripping sarcasm", "nervous laugh, then defiant", "slow and deadly calm". Play what you're really doing: a bluff might sound wounded and sincere.`;

/** Give seats unique, readable names: "Claude", or "Claude-1"/"Claude-2" when a provider appears twice */
export function nameSeats(configs: SeatConfig[]): Seat[] {
    const baseNames = configs.map(c => c.kind === "human"
        ? "Human"
        : getProviderDisplayName(c.provider));
    const totals = new Map<string, number>();
    baseNames.forEach((n, i) => { if (!configs[i].name) totals.set(n, (totals.get(n) ?? 0) + 1); });
    const counters = new Map<string, number>();
    const used = new Set<string>();

    return configs.map((config, i) => {
        let name = config.name?.trim();
        if (!name) {
            const base = baseNames[i];
            const n = (counters.get(base) ?? 0) + 1;
            counters.set(base, n);
            name = (totals.get(base) ?? 0) > 1 ? `${base}-${n}` : base;
        }
        let unique = name;
        for (let k = 2; used.has(unique.toLowerCase()); k++) unique = `${name}-${k}`;
        used.add(unique.toLowerCase());

        return config.kind === "human"
            ? { id: unique, name: unique, kind: "human", ...(config.voice ? { voice: config.voice } : {}) }
            : { id: unique, name: unique, kind: "ai", provider: config.provider, mode: config.mode ?? "stateless", model: config.model, personality: config.personality ?? "neutral", ...(config.voice ? { voice: config.voice } : {}) };
    });
}

/**
 * Give every seat without a chosen voice the next unused voice from the pool, in seat order
 * (with no choices, seat i gets pool[i]). Voices repeat only when the table outgrows the pool.
 */
export function assignVoices(seats: Seat[], pool: string[]): void {
    if (!pool.length) return;
    const taken = new Set(seats.map(s => s.voice).filter(Boolean));
    let next = 0;
    for (const seat of seats) {
        if (seat.voice) continue;
        const free = pool.find(v => !taken.has(v));
        seat.voice = free ?? pool[next++ % pool.length];
        taken.add(seat.voice);
    }
}

export class GameSession {
    readonly id: string;
    readonly game: GameDefinition<any>;
    readonly seats: Seat[];
    readonly seed: number;
    readonly config: unknown;
    readonly rawConfig: Record<string, unknown>;
    readonly events: GameEvent[] = [];
    status: SessionStatus = "pending";
    outcome?: GameOutcome;
    error?: string;
    startedAt?: number;
    endedAt?: number;

    private readonly rng: Rng;
    private readonly options: SessionOptions;
    private readonly abort = new AbortController();
    private readonly listeners = new Set<Listener>();
    private readonly controllers = new Map<PlayerId, PlayerController>();
    private readonly agents = new Map<PlayerId, Agent>();
    private readonly remote = new Map<PlayerId, RemoteHumanController>();
    private decisionCounter = 0;
    private briefed = false;

    constructor(options: SessionOptions) {
        const { game } = options;
        if (options.seats.length < game.minPlayers || options.seats.length > game.maxPlayers) {
            throw new Error(`${game.name} needs ${game.minPlayers}-${game.maxPlayers} players (got ${options.seats.length})`);
        }
        this.options = options;
        this.id = options.id ?? randomUUID();
        this.game = game;
        this.seats = nameSeats(options.seats);
        assignVoices(this.seats, options.voicePool ?? []);
        this.rawConfig = options.config ?? {};
        this.config = game.parseConfig(this.rawConfig, this.seats.length);
        this.seed = options.seed ?? randomSeed();
        this.rng = createRng(this.seed);

        // Humans exist from the start so they see every event
        for (const seat of this.seats) {
            if (seat.kind !== "human") continue;
            if (options.humans && options.humans !== "remote") {
                this.controllers.set(seat.id, new ConsoleHumanController(seat, options.humans.console));
            } else {
                const controller = new RemoteHumanController();
                this.remote.set(seat.id, controller);
                this.controllers.set(seat.id, controller);
            }
        }
    }

    // ------------------------------------------------------------------ viewers

    /** Stream events this viewer may see. Replays the backlog first (or only events after `after`, for reconnects). */
    subscribe(viewer: Viewer, send: (event: GameEvent) => void, { replay = true, after = 0 } = {}): () => void {
        if (viewer.kind === "player" && !this.seats.some(s => s.id === viewer.playerId)) {
            throw new Error(`No player named "${viewer.playerId}" in this game`);
        }
        if (replay) for (const event of this.events) if (event.seq > after && canSee(viewer, event.visibility)) send(event);
        const listener = { viewer, send };
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    /** Decisions waiting on web humans (all, or one player's) */
    pendingDecisions(playerId?: PlayerId): DecisionRequest[] {
        return [...this.remote.entries()]
            .filter(([id]) => !playerId || id === playerId)
            .flatMap(([, c]) => c.pending());
    }

    submitDecision(decisionId: string, values: DecisionValues): { ok: true } | { ok: false; errors: string[] } {
        for (const controller of this.remote.values()) {
            if (controller.pending().some(r => r.id === decisionId)) return controller.submit(decisionId, values);
        }
        return { ok: false, errors: ["No decision with that ID is waiting"] };
    }

    cancel(reason = "Game cancelled"): void {
        if (!this.abort.signal.aborted) this.abort.abort(reason);
    }

    usage(): { total: TokenUsage; byPlayer: Record<PlayerId, TokenUsage> } {
        const byPlayer: Record<PlayerId, TokenUsage> = {};
        const total = { calls: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0 };
        for (const [id, agent] of this.agents) {
            byPlayer[id] = { ...agent.usage };
            for (const key of Object.keys(total) as Array<keyof typeof total>) total[key] += agent.usage[key];
        }
        return { total, byPlayer };
    }

    // ------------------------------------------------------------------ running

    async run(): Promise<GameRecord | undefined> {
        if (this.status !== "pending") throw new Error("A session can only run once");
        this.status = "running";
        this.startedAt = Date.now();

        this.emit("session.started", {
            sessionId: this.id,
            gameType: this.game.id,
            gameName: this.game.name,
            gameVersion: this.game.version,
            schemaVersion: EVENT_SCHEMA_VERSION,
            seed: this.seed,
            players: this.seats,
            config: this.rawConfig,
        }, { text: `🎮 ${this.game.name} with ${this.seats.map(s => s.name).join(", ")}` });

        try {
            this.outcome = await this.game.run(this.context());
            this.status = "finished";
        } catch (err) {
            if (this.abort.signal.aborted || err instanceof SessionAbortedError) {
                this.status = "cancelled";
                this.error = String(this.abort.signal.reason ?? (err as Error).message);
            } else {
                this.status = "error";
                this.error = err instanceof Error ? err.message : String(err);
            }
            this.emit("error", { message: this.error }, { text: `⚠️ ${this.status === "cancelled" ? "Game stopped" : "Game error"}: ${this.error}` });
            this.cancel(this.error);
        } finally {
            this.endedAt = Date.now();
            await Promise.allSettled([...this.controllers.values()].map(c => c.dispose()));
        }
        this.emit("session.ended", { status: this.status, error: this.error });
        return this.status === "finished" ? this.toRecord() : undefined;
    }

    toRecord(): GameRecord {
        if (!this.outcome || !this.startedAt) throw new Error("Game has not finished");
        const endedAt = this.endedAt ?? Date.now();
        return {
            schema: 2,
            eventSchema: EVENT_SCHEMA_VERSION,
            id: this.id,
            gameType: this.game.id,
            gameName: this.game.name,
            gameVersion: this.game.version,
            startedAt: new Date(this.startedAt).toISOString(),
            endedAt: new Date(endedAt).toISOString(),
            durationMs: endedAt - this.startedAt,
            seed: this.seed,
            config: this.rawConfig,
            seats: this.seats,
            outcome: this.outcome,
            events: this.events,
            usage: this.usage(),
        };
    }

    // ------------------------------------------------------------------ internals

    private emit(type: string, data: Record<string, unknown>, options: EmitOptions = {}): GameEvent {
        const event: GameEvent = {
            seq: this.events.length + 1,
            at: this.startedAt ? Date.now() - this.startedAt : 0,
            type,
            visibility: options.visibility ?? PUBLIC,
            data,
            ...(options.text ? { text: options.text } : {}),
        };
        this.events.push(event);

        for (const listener of this.listeners) {
            if (!canSee(listener.viewer, event.visibility)) continue;
            try { listener.send(event); } catch { /* a broken viewer must not stop the game */ }
        }
        for (const [playerId, controller] of this.controllers) {
            if (canSee({ kind: "player", playerId }, event.visibility)) controller.observe(event);
        }
        return event;
    }

    private seat(playerId: PlayerId): Seat {
        const seat = this.seats.find(s => s.id === playerId);
        if (!seat) throw new Error(`Unknown player "${playerId}"`);
        return seat;
    }

    private throwIfCancelled(): void {
        if (this.abort.signal.aborted) throw new SessionAbortedError(String(this.abort.signal.reason));
    }

    private onExchange(playerId: PlayerId, exchange: AIExchange): void {
        this.emit("ai.exchange", {
            playerId,
            decision: exchange.decision,
            prompt: exchange.prompt,
            response: exchange.response,
            ms: exchange.ms,
            attempt: exchange.attempt,
            inputTokens: exchange.usage?.inputTokens,
            outputTokens: exchange.usage?.outputTokens,
            cachedInputTokens: exchange.usage?.cachedInputTokens || undefined,
            cacheWriteTokens: exchange.usage?.cacheWriteTokens || undefined,
        }, { visibility: SPECTATORS });

        const budget = this.options.tokenBudget;
        if (budget) {
            const { total } = this.usage();
            if (total.inputTokens + total.outputTokens > budget) this.cancel(`Token budget of ${budget.toLocaleString()} exceeded`);
        }
    }

    private async brief(briefs: Record<PlayerId, PlayerBrief>): Promise<void> {
        if (this.briefed) throw new Error("brief() can only be called once");
        this.briefed = true;
        const getPersonality = this.options.getPersonality ?? getPersonalityById;

        for (const seat of this.seats) {
            const brief = briefs[seat.id];
            if (!brief) throw new Error(`No brief for ${seat.name}`);
            this.emit("player.briefed", { playerId: seat.id, summary: brief.summary }, {
                visibility: only(seat.id),
                text: `🎴 ${seat.name}'s secret: ${brief.summary}`,
            });
            if (seat.kind !== "ai") continue;

            const personality = getPersonality(seat.personality ?? "neutral");
            const agent = new Agent({
                name: seat.name,
                systemPrompt: applyPersonalityToPrompt(brief.prompt, personality) + "\n" + TABLE_PROTOCOL,
                provider: seat.provider,
                mode: seat.mode,
                model: seat.model,
                providerInstance: this.options.createProvider?.(seat),
            });
            seat.model = agent.model;
            seat.mode = agent.mode;
            this.agents.set(seat.id, agent);
            this.controllers.set(seat.id, new AIController(seat, agent, {
                rng: this.rng,
                onExchange: exchange => this.onExchange(seat.id, exchange),
            }));
            this.emit("ai.created", {
                playerId: seat.id, provider: seat.provider!, model: agent.model, mode: agent.mode, systemPrompt: agent.systemPrompt,
            }, { visibility: SPECTATORS });
        }
        await Promise.all([...this.agents.values()].map(a => a.ready));
    }

    private async decide(playerId: PlayerId, spec: DecisionSpec): Promise<DecisionValues> {
        this.throwIfCancelled();
        const controller = this.controllers.get(playerId);
        if (!controller) throw new Error(`${playerId} has no controller yet - call brief() before decide()`);
        const seat = this.seat(playerId);
        // Spoken decisions also ask AI players how the line is delivered (humans just say it)
        const fields = spec.tone && seat.kind === "ai" ? [...spec.fields, TONE_FIELD, DELIVERY_FIELD] : spec.fields;
        const request: DecisionRequest = { ...spec, fields, id: `d${++this.decisionCounter}`, playerId };

        // Register the decision before announcing it, so an immediate answer finds it waiting
        const pending = controller.decide(request, this.abort.signal);
        this.emit("decision.requested", {
            decisionId: request.id,
            playerId,
            kind: spec.kind,
            title: spec.title,
            ...(seat.kind === "human" ? { prompt: spec.prompt, fields: spec.fields } : {}),
        }, { visibility: only(playerId) });

        const result = await pending;
        this.throwIfCancelled();

        if (result.thought) {
            this.emit("player.thought", { playerId, text: result.thought, decision: spec.kind, ...(spec.minorThought ? { minor: true } : {}) }, {
                visibility: SPECTATORS,
                text: `💭 ${seat.name}: ${result.thought}`,
            });
        }
        this.emit("decision.resolved", {
            decisionId: request.id, playerId, kind: spec.kind, values: result.values, source: result.source, error: result.error,
        }, { visibility: only(playerId) });
        if (result.source === "fallback") {
            this.emit("error", { message: `${seat.name}'s reply couldn't be used (${result.error}); picked for them at random`, playerId }, {
                visibility: SPECTATORS,
                text: `⚠️ ${seat.name}'s reply couldn't be used; picked for them at random`,
            });
        }
        return result.values;
    }

    private context(): GameContext<any> {
        const session = this;
        return {
            config: this.config,
            players: this.seats,
            rng: this.rng,
            signal: this.abort.signal,
            name: id => session.seat(id).name,
            emit: (type: string, data: Record<string, unknown>, options?: EmitOptions) => session.emit(type, data, options),
            narrate(text, options = {}) {
                session.emit("narration", { text, tone: options.tone }, { visibility: options.visibility ?? PUBLIC, text });
            },
            phase(phase, label, extra = {}) {
                session.emit("phase.started", { phase, label, ...extra }, { text: `\n— ${label} —` });
            },
            say(playerId: PlayerId, text: string, style: SpeechStyle, options: { to?: PlayerId; label?: string; text?: string; tone?: string; delivery?: string } = {}) {
                const name = session.seat(playerId).name;
                const to = options.to ? ` → ${session.seat(options.to).name}` : "";
                const delivery = cleanDelivery(options.delivery);
                session.emit("player.spoke", {
                    playerId, text, style, to: options.to, label: options.label,
                    ...(isTone(options.tone) ? { tone: options.tone } : {}), ...(delivery ? { delivery } : {}),
                }, {
                    text: options.text ?? `${name}${to}${options.label ? ` (${options.label})` : ""}: "${text}"`,
                });
            },
            brief: briefs => session.brief(briefs),
            decide: (playerId, spec) => session.decide(playerId, spec),
            async decideAll(requests: Array<[PlayerId, DecisionSpec]>) {
                const results = await Promise.all(requests.map(([id, spec]) => session.decide(id, spec)));
                return new Map(requests.map(([id], i) => [id, results[i]]));
            },
        };
    }
}

export type { Visibility };
