import type { Tone } from "../engine";

/** Text-to-speech providers: Qwen3-TTS on your own GPU (free) or ElevenLabs (billed per character) */
export const VOICE_PROVIDERS = ["qwen", "elevenlabs"] as const;
export type VoiceProviderId = typeof VOICE_PROVIDERS[number];

export function isVoiceProvider(value: unknown): value is VoiceProviderId {
    return typeof value === "string" && (VOICE_PROVIDERS as readonly string[]).includes(value);
}

export interface Voice {
    id: string;
    name: string;
    gender?: "female" | "male";
    description?: string;
    /** Designed or cloned by you (Qwen3-TTS) rather than built in */
    custom?: boolean;
}

export interface Word {
    text: string;
    startMs: number;
    endMs: number;
}

/** One line to voice */
export interface SpeechRequest {
    /** As spoken (no emoji) */
    text: string;
    voice: string;
    tone?: Tone;
    /** The player's own actor's note ("mock outrage"), for voices that take direction */
    delivery?: string;
    /** Said by the narrator rather than a player */
    narrator?: boolean;
    /** A player's private thought, heard only by all-seeing viewers: said quietly, to themselves */
    aside?: boolean;
}

export interface Speech {
    /** MP3 */
    audio: Buffer;
    durationMs: number;
    /** Word timings for lip sync and subtitles (empty if the provider has none) */
    words: Word[];
}

export interface EngineStatus {
    /** Can make new clips right now */
    available: boolean;
    /** Why not, in words for the UI */
    reason?: string;
}

/** Raised when a provider can't make new clips (no key, local server not running); the API answers 503 */
export class VoiceUnavailableError extends Error {}

export interface VoiceEngine {
    readonly id: VoiceProviderId;
    readonly label: string;
    /** Part of every clip's cache key, so a different model never reuses old clips */
    readonly model: string;
    /** New clips cost money (shown before voicing a whole replay) */
    readonly billed: boolean;
    /** Voices players get, in seat order */
    readonly pool: Voice[];
    readonly narrator: Voice;
    status(): Promise<EngineStatus>;
    /** Every voice this provider can speak with, for pickers */
    voices(): Voice[];
    /** Whether a voice ID belongs to this provider (seats keep the voice they were given when the game started) */
    accepts(voice: string): boolean;
    /** How a line is performed beyond its words; part of the clip's cache key ("" when nothing changes it) */
    direction(request: SpeechRequest): string;
    speak(request: SpeechRequest): Promise<Speech>;
}
