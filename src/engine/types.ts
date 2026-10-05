import type { AgentMode } from "../agent/agent";
import type { ProviderType } from "../agent/providers/types";
import type { FieldSpec } from "./decisions";

export type PlayerId = string;

/** What the host asks for when setting up a seat */
export type SeatConfig =
    | { kind: "human"; name?: string }
    | { kind: "ai"; provider: ProviderType; mode?: AgentMode; model?: string; personality?: string; name?: string };

/** A seat at the table once the session has named it */
export interface Seat {
    id: PlayerId;
    name: string;
    kind: "ai" | "human";
    provider?: ProviderType;
    model?: string;
    mode?: AgentMode;
    personality?: string;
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
    inputTokens: number;
    outputTokens: number;
}

/** Payloads of the events every game shares. The UI and analytics understand these without game-specific code. */
export interface CoreEventData {
    "session.started": {
        sessionId: string;
        gameType: string;
        gameName: string;
        gameVersion: string;
        seed: number;
        players: Seat[];
        config: Record<string, unknown>;
    };
    "session.ended": { status: SessionStatus; error?: string };
    "phase.started": { phase: string; label: string; round?: number; totalRounds?: number };
    "narration": { text: string; tone?: "info" | "night" | "dramatic" };
    /** A player's secret briefing (role card) */
    "player.briefed": { playerId: PlayerId; summary: string };
    "player.spoke": { playerId: PlayerId; text: string; style: SpeechStyle; to?: PlayerId; label?: string };
    "player.thought": { playerId: PlayerId; text: string; decision: string };
    "player.reacted": { playerId: PlayerId; emoji: string; text: string; to?: PlayerId };
    /** Short label under a player's seat (e.g. their current card for spectators) */
    "player.status": { playerId: PlayerId; label: string; team?: string };
    "player.revealed": { playerId: PlayerId; role: string; team: string; detail?: string };
    "decision.requested": { decisionId: string; playerId: PlayerId; kind: string; title: string; prompt?: string; fields?: FieldSpec[] };
    "decision.resolved": { decisionId: string; playerId: PlayerId; kind: string; values: Record<string, string>; source: "ai" | "human" | "fallback"; error?: string };
    "vote.cast": { ballot: string; voterId: PlayerId; choice: string; reason?: string };
    "vote.tallied": { ballot: string; title: string; counts: Record<string, number>; outcome: string; margin: number };
    "board.status": { entries: BoardEntry[] };
    /** A grid of cards on the table (e.g. Codenames words). Emit a public version and, for players who know more, a keyed one. */
    "board.grid": { columns: number; cells: GridCell[] };
    "game.ended": { winningTeams: string[]; winners: PlayerId[]; reason: string };
    "ai.created": { playerId: PlayerId; provider: string; model: string; mode: string; systemPrompt: string };
    "ai.exchange": { playerId: PlayerId; decision: string; prompt: string; response: string; ms: number; inputTokens?: number; outputTokens?: number };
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
    meta?: { rating?: -1 | 0 | 1; favorite?: boolean; tags?: string[]; legacy?: boolean };
}
