import type { DecisionSpec, DecisionValues } from "./decisions";
import type { Rng } from "./rng";
import type {
    CoreEventData, CoreEventType, GameEvent, GameOutcome, GameRecord, Moment, PlayerId, Seat, SpeechStyle, Visibility,
} from "./types";

export type ConfigField =
    | { key: string; label: string; type: "number"; default: number; min?: number; max?: number; help?: string }
    | { key: string; label: string; type: "boolean"; default: boolean; help?: string }
    | { key: string; label: string; type: "select"; default: string; options: { value: string; label: string }[]; help?: string }
    | { key: string; label: string; type: "text"; default: string; placeholder?: string; help?: string };

export interface GamePreset {
    id: string;
    name: string;
    description: string;
    /** Suggested player count */
    players?: number;
    config: Record<string, unknown>;
}

/** What the game library shows */
export interface GameInfo {
    id: string;
    name: string;
    tagline: string;
    description: string;
    /** Short rule bullets */
    rules: string[];
    minPlayers: number;
    maxPlayers: number;
    /** Typical length in minutes with AI players */
    minutes: [number, number];
    tags: string[];
    /** Bump when rules or prompts change, so stats compare like with like */
    version: string;
}

export interface PlayerBrief {
    /** Full system prompt for an AI in this seat (rules + secret) */
    prompt: string;
    /** One-line secret shown to the player (and spectators), e.g. "You are the Spy" */
    summary: string;
}

export interface EmitOptions {
    visibility?: Visibility;
    text?: string;
}

/** The engine services a game uses while it runs */
export interface GameContext<C> {
    readonly config: C;
    readonly players: readonly Seat[];
    readonly rng: Rng;
    readonly signal: AbortSignal;
    name(playerId: PlayerId): string;
    emit<T extends CoreEventType>(type: T, data: CoreEventData[T], options?: EmitOptions): GameEvent;
    emit(type: string, data: Record<string, unknown>, options?: EmitOptions): GameEvent;
    /** Announcement from the game itself (public unless a visibility is given) */
    narrate(text: string, options?: { visibility?: Visibility; tone?: "info" | "night" | "dramatic" }): void;
    phase(phase: string, label: string, extra?: { round?: number; totalRounds?: number }): void;
    /** A player says something out loud */
    /** tone and delivery: how the line is performed (see spokenWith()) */
    say(playerId: PlayerId, text: string, style: SpeechStyle, options?: { to?: PlayerId; label?: string; text?: string; tone?: string; delivery?: string }): void;
    /** Deal secrets: creates AI players with their system prompts. Call once, before other game events. */
    brief(briefs: Record<PlayerId, PlayerBrief>): Promise<void>;
    decide(playerId: PlayerId, spec: DecisionSpec): Promise<DecisionValues>;
    /** Ask several players at once (simultaneous decisions); nobody sees the others' answers */
    decideAll(requests: Array<[PlayerId, DecisionSpec]>): Promise<Map<PlayerId, DecisionValues>>;
}

export interface GameDefinition<C = Record<string, unknown>> extends GameInfo {
    configFields(): ConfigField[];
    presets?(): GamePreset[];
    /** Validate raw config for this many players. Throw ConfigError with a readable message. */
    parseConfig(raw: Record<string, unknown>, playerCount: number): C;
    run(ctx: GameContext<C>): Promise<GameOutcome>;
    /** Game-specific highlight moments for the drama score */
    findMoments?(record: GameRecord): Moment[];
}

export class ConfigError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "ConfigError";
    }
}

/** Read declared fields from raw input, applying defaults, coercion and bounds */
export function readConfigFields(fields: ConfigField[], raw: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const field of fields) {
        const value = raw[field.key];
        switch (field.type) {
            case "number": {
                const n = value === undefined || value === "" ? field.default : Number(value);
                if (!Number.isFinite(n)) throw new ConfigError(`${field.label} must be a number`);
                if (field.min !== undefined && n < field.min) throw new ConfigError(`${field.label} must be at least ${field.min}`);
                if (field.max !== undefined && n > field.max) throw new ConfigError(`${field.label} must be at most ${field.max}`);
                out[field.key] = Math.round(n);
                break;
            }
            case "boolean":
                out[field.key] = value === undefined ? field.default : value === true || value === "true";
                break;
            case "select": {
                const v = value === undefined || value === "" ? field.default : String(value);
                if (!field.options.some(o => o.value === v)) throw new ConfigError(`${field.label}: "${v}" is not an option`);
                out[field.key] = v;
                break;
            }
            case "text":
                out[field.key] = value === undefined ? field.default : String(value).trim();
                break;
        }
    }
    return out;
}
