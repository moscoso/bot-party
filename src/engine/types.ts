import type { AgentMode } from "../agent/agent";
import type { ProviderType } from "../agent/providers/types";
import type { FieldSpec } from "./decisions";
import type { Tone } from "./tones";

export type PlayerId = string;

/**
 * Version of the event format below (envelope + core event payloads), documented in docs/EVENTS.md.
 * Adding optional fields keeps the version; renaming, removing or changing the meaning of a field bumps it.
 */
export const EVENT_SCHEMA_VERSION = 1;

/** What the host asks for when setting up a seat */
export type SeatConfig =
    | { kind: "human"; name?: string; voice?: string }
    | { kind: "ai"; provider: ProviderType; mode?: AgentMode; model?: string; personality?: string; name?: string; voice?: string };

/** A seat at the table once the session has named it */
export interface Seat {
    id: PlayerId;
    name: string;
    kind: "ai" | "human";
    provider?: ProviderType;
    model?: string;
    mode?: AgentMode;
    personality?: string;
    /** Voice ID for text-to-speech, fixed for the whole game so every viewer hears the same voice */
    voice?: string;
}

// ---------------------------------------------------------------------------
// Visibility: who is allowed to see an event
// ---------------------------------------------------------------------------

export type Visibility =
    | { scope: "public" }
    | { scope: "players"; playerIds: PlayerId[] }
    /** Only all-seeing spectators: secrets, AI reasoning, prompts */
    | { scope: "spectators" };

export const PUBLIC: Visibility = { scope: "public" };
export const SPECTATORS: Visibility = { scope: "spectators" };
export function only(...playerIds: PlayerId[]): Visibility {
    return { scope: "players", playerIds };
}

/** Who is looking at a session's event stream */
export type Viewer =
    | { kind: "omniscient" }
    /** Sees only public events, like an audience member at the table */
    | { kind: "audience" }
    /** Sees what one player sees */
    | { kind: "player"; playerId: PlayerId };

export function canSee(viewer: Viewer, visibility: Visibility): boolean {
    if (viewer.kind === "omniscient") return true;
    if (visibility.scope === "public") return true;
    if (viewer.kind === "player" && visibility.scope === "players") return visibility.playerIds.includes(viewer.playerId);
    return false;
}

/** Parse "omniscient" | "audience" | "player:<id>" (default omniscient) */
export function parseViewer(value: string | null | undefined): Viewer {
    if (!value || value === "omniscient") return { kind: "omniscient" };
    if (value === "audience") return { kind: "audience" };
    if (value.startsWith("player:")) return { kind: "player", playerId: value.slice("player:".length) };
    throw new Error(`Unknown viewer "${value}" (use omniscient, audience, or player:<id>)`);
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export interface GameEvent<D = Record<string, any>> {
    /** Position in the session's event log, starting at 1 */
    seq: number;
    /** Milliseconds since the session started */
    at: number;
    /** Core types (see CoreEventData) or game-specific "<gameId>.<name>" */
    type: string;
    visibility: Visibility;
    data: D;
    /** Human-readable line for logs, narration and AI observations */
    text?: string;
}

export type SpeechStyle = "question" | "answer" | "statement" | "accusation" | "defense" | "guess" | "vote";

export interface BoardEntry {
    key: string;
    label: string;
    value: string;
}

export interface GridCell {
    text: string;
    /** Team or category color; set when revealed, or for viewers who know the key */
    color?: string;
    revealed?: boolean;
}

export interface TokenUsage {
    calls: number;
    /** Every prompt token, including cached and cache-written ones */
    inputTokens: number;
    /** Every output token, including reasoning/thinking */
    outputTokens: number;
    /** Part of inputTokens read from a prompt cache (missing on older records) */
    cachedInputTokens?: number;
    /** Part of inputTokens written to a prompt cache (missing on older records) */
    cacheWriteTokens?: number;
}

/** Payloads of the events every game shares. The UI and analytics understand these without game-specific code. */
export interface CoreEventData {
    "session.started": {
        sessionId: string;
        gameType: string;
        gameName: string;
        gameVersion: string;
        schemaVersion: number;
        seed: number;
        players: Seat[];
        config: Record<string, unknown>;
    };
    "session.ended": { status: SessionStatus; error?: string };
    "phase.started": { phase: string; label: string; round?: number; totalRounds?: number };
    "narration": { text: string; tone?: "info" | "night" | "dramatic" };
    /** A player's secret briefing (role card) */
    "player.briefed": { playerId: PlayerId; summary: string };
    "player.spoke": { playerId: PlayerId; text: string; style: SpeechStyle; to?: PlayerId; label?: string; tone?: Tone };
    /** An AI's private plan, written before it acts; minor = from a routine decision, listed but not played out */
    "player.thought": { playerId: PlayerId; text: string; decision: string; minor?: boolean };
    "player.reacted": { playerId: PlayerId; emoji: string; text: string; to?: PlayerId; tone?: Tone };
    /** Short label under a player's seat (e.g. their current card for spectators) */
    "player.status": { playerId: PlayerId; label: string; team?: string };
    "player.revealed": { playerId: PlayerId; role: string; team: string; detail?: string };
    "decision.requested": { decisionId: string; playerId: PlayerId; kind: string; title: string; prompt?: string; fields?: FieldSpec[] };
    "decision.resolved": { decisionId: string; playerId: PlayerId; kind: string; values: Record<string, string>; source: "ai" | "human" | "fallback"; error?: string };
    "vote.cast": { ballot: string; voterId: PlayerId; choice: string; reason?: string; tone?: Tone };
    "vote.tallied": { ballot: string; title: string; counts: Record<string, number>; outcome: string; margin: number };
    "board.status": { entries: BoardEntry[] };
    /** A grid of cards on the table (e.g. Codenames words). Emit a public version and, for players who know more, a keyed one. */
    "board.grid": { columns: number; cells: GridCell[] };
    "game.ended": { winningTeams: string[]; winners: PlayerId[]; reason: string };
    "ai.created": { playerId: PlayerId; provider: string; model: string; mode: string; systemPrompt: string };
    "ai.exchange": {
        playerId: PlayerId; decision: string; prompt: string; response: string; ms: number; attempt: number;
        inputTokens?: number; outputTokens?: number; cachedInputTokens?: number; cacheWriteTokens?: number;
    };
    "error": { message: string; playerId?: PlayerId };
}

export type CoreEventType = keyof CoreEventData;

export type SessionStatus = "pending" | "running" | "finished" | "cancelled" | "error";

// ---------------------------------------------------------------------------
// Outcomes and records
// ---------------------------------------------------------------------------

export interface GameOutcome {
    /** Teams that won (a game can have several winners, or none) */
    winningTeams: string[];
    winners: PlayerId[];
    reason: string;
    /** Final role and team per player; startRole when it changed during the game */
    roles: Record<PlayerId, { role: string; team: string; startRole?: string }>;
    /** Setup labels used for balance stats, e.g. { location: "Beach" } */
    tags?: Record<string, string>;
}

export interface Moment {
    /** Event this moment points at */
    seq: number;
    title: string;
    detail?: string;
    /** How much this moment adds to the drama score */
    weight: number;
}

export interface DramaReport {
    score: number;
    moments: Moment[];
}

/** Audio for a replay's spoken lines; see docs/EVENTS.md */
export interface VoiceManifest {
    /** Who voiced it: ElevenLabs, or Qwen3-TTS on your own GPU */
    provider: "elevenlabs" | "qwen";
    model: string;
    narratorVoice: string;
    createdAt: string;
    /** One entry per spoken line, keyed by the event's seq */
    lines: Record<number, { clipId: string; voice: string; speakerId: PlayerId | null; text: string; durationMs: number; tone?: Tone; delivery?: string }>;
}

export interface Recap {
    headline: string;
    summary: string;
    mvp: string;
    bestBluff: string;
    biggestBlunder: string;
    provider: string;
    model: string;
    createdAt: string;
}

/** A finished game, persisted for replays and stats */
export interface GameRecord {
    schema: 2;
    /** EVENT_SCHEMA_VERSION the events were written with (missing on older records = 1) */
    eventSchema?: number;
    id: string;
    gameType: string;
    gameName: string;
    gameVersion: string;
    startedAt: string;
    endedAt: string;
    durationMs: number;
    seed: number;
    config: Record<string, unknown>;
    seats: Seat[];
    outcome: GameOutcome;
    events: GameEvent[];
    usage: { total: TokenUsage; byPlayer: Record<PlayerId, TokenUsage> };
    drama?: DramaReport;
    recap?: Recap;
    /** Pre-generated voice clips for every spoken line, for video rendering */
    voice?: VoiceManifest;
    meta?: { rating?: -1 | 0 | 1; favorite?: boolean; tags?: string[]; legacy?: boolean };
}
