import type { Tone } from "../engine";
import { EngineStatus, Speech, SpeechRequest, Voice, VoiceEngine, VoiceUnavailableError, Word } from "./engine";

/**
 * Qwen3-TTS's preset speakers (its CustomVoice model), in the order seats get them: alternating like the
 * ElevenLabs pool, so a seat keeps its gender when you switch provider. Only Ryan and Aiden are native English
 * speakers; the rest speak English with an accent. Ryan narrates.
 */
export const QWEN_PRESETS: Voice[] = [
    { id: "serena", name: "Serena", gender: "female", description: "Warm, gentle young woman (native Chinese)" },
    { id: "aiden", name: "Aiden", gender: "male", description: "Sunny American man, clear midrange (native English)" },
    { id: "vivian", name: "Vivian", gender: "female", description: "Bright, slightly edgy young woman (native Chinese)" },
    { id: "uncle_fu", name: "Uncle Fu", gender: "male", description: "Seasoned man, low and mellow (native Chinese)" },
    { id: "sohee", name: "Sohee", gender: "female", description: "Warm Korean woman, rich emotion (native Korean)" },
    { id: "dylan", name: "Dylan", gender: "male", description: "Youthful Beijing man, clear and natural (native Chinese)" },
    { id: "ono_anna", name: "Ono Anna", gender: "female", description: "Playful Japanese woman, light and nimble (native Japanese)" },
    { id: "eric", name: "Eric", gender: "male", description: "Lively Chengdu man, husky and bright (native Chinese)" },
    { id: "ryan", name: "Ryan", gender: "male", description: "Dynamic man with a strong rhythmic drive (native English)" },
];

/** How each tone is performed. Qwen3-TTS takes plain-English direction with every line. */
export const TONE_DIRECTION: Record<Tone, string> = {
    neutral: "",
    happy: "Speak happily, with a warm smile in your voice.",
    confident: "Speak confidently, calm and self-assured.",
    excited: "Speak excitedly, fast and full of energy.",
    playful: "Speak playfully, teasing and light-hearted.",
    sad: "Speak sadly, in a low, heavy voice.",
    bored: "Speak in a bored, flat, unimpressed voice.",
    fear: "Speak fearfully, nervous and shaky.",
    confused: "Speak in a confused, puzzled, hesitant voice.",
    disgust: "Speak with disgust and contempt.",
    anger: "Speak angrily, sharp and intense.",
    surprise: "Speak in shock, with great surprise.",
};

export const NARRATOR_DIRECTION = "Narrate like a storyteller hosting a mystery game: dramatic, suspenseful and clear.";

/** A player's thought: an inner voice, so it sounds different from what they say out loud */
export const ASIDE_DIRECTION = "Speak softly and quietly, as if thinking to yourself: low, intimate and unhurried.";

/** Custom voice IDs (the voice server's rule) */
const CUSTOM_ID = /^[a-z][a-z0-9_]{1,31}$/;

export interface QwenOptions {
    /** The local voice server (default QWEN_TTS_URL, else http://127.0.0.1:8765) */
    url?: string;
    model?: string;
    fetch?: typeof fetch;
    /** Voice IDs players get in seat order (default QWEN_TTS_VOICES, else the presets) */
    pool?: string[];
    /** Default QWEN_TTS_NARRATOR, else Ryan */
    narrator?: string;
}

interface Health {
    ok: boolean;
    status: string;
    error: string | null;
    voices: Array<{ id: string; name: string; description?: string; source?: string }>;
}

/** A custom voice to keep: a designed draft, or a recording to clone */
export type NewVoice = { id: string; name: string } & ({ draft: string } | { audio: string; transcript?: string });

/** An error from the voice server that the API passes on with the same status (bad input, unknown voice) */
export class VoiceServerError extends Error {
    constructor(readonly status: number, message: string) {
        super(message);
    }
}

const NOT_RUNNING = "The local voice server isn't running: start it with npm run tts";

/** Qwen3-TTS on your own GPU, through the voice server in tts-server/ (free, so nothing is billed) */
export class QwenEngine implements VoiceEngine {
    readonly id = "qwen" as const;
    readonly label = "Qwen3-TTS (local)";
    readonly billed = false;
    readonly model: string;
    readonly url: string;
    readonly pool: Voice[];
    readonly narrator: Voice;
    private health: { at: number; value?: Health; error?: string } | null = null;

    constructor(private readonly options: QwenOptions = {}) {
        this.url = (options.url || process.env.QWEN_TTS_URL || "http://127.0.0.1:8765").replace(/\/+$/, "");
        this.model = options.model || "qwen3-tts-12hz-1.7b";
        const ids = options.pool ?? (process.env.QWEN_TTS_VOICES ?? "").split(",").map(s => s.trim()).filter(id => /^\w+$/.test(id));
        this.pool = (ids.length ? ids : QWEN_PRESETS.slice(0, 8).map(v => v.id)).map(id => this.describe(id));
        this.narrator = this.describe(options.narrator ?? (process.env.QWEN_TTS_NARRATOR?.trim() || "ryan"));
    }

    private describe(id: string): Voice {
        return QWEN_PRESETS.find(v => v.id === id) ?? { id, name: id, custom: true };
    }

    private async refresh(): Promise<void> {
        if (this.health && Date.now() - this.health.at < 3000) return;
        try {
            const res = await (this.options.fetch ?? fetch)(`${this.url}/health`, { signal: AbortSignal.timeout(2000) });
            this.health = { at: Date.now(), value: await res.json() as Health };
        } catch {
            this.health = { at: Date.now(), error: NOT_RUNNING };
        }
    }

    async status(): Promise<EngineStatus> {
        await this.refresh();
        const health = this.health!;
        if (!health.value) return { available: false, reason: health.error ?? NOT_RUNNING };
        if (health.value.error) return { available: false, reason: `The local voice server failed to start: ${health.value.error}` };
        if (!health.value.ok) return { available: false, reason: `The local voice server is still starting (${health.value.status})` };
        return { available: true };
    }

    /** Your custom voices first, then the presets */
    voices(): Voice[] {
        const custom = (this.health?.value?.voices ?? []).map(v => ({ id: v.id, name: v.name, description: v.description, custom: true }));
        return [...custom, ...QWEN_PRESETS];
    }

    accepts(voice: string): boolean {
        if (QWEN_PRESETS.some(v => v.id === voice)) return true;
        const known = this.health?.value?.voices;
        return known ? known.some(v => v.id === voice) : CUSTOM_ID.test(voice);
    }

    /** The tone's direction plus the player's own actor's note, e.g. "Speak angrily, sharp and intense. Delivery: mock outrage." */
    direction({ tone, delivery, narrator, aside }: SpeechRequest): string {
        if (narrator) return NARRATOR_DIRECTION;
        if (aside) return ASIDE_DIRECTION;
        return [tone ? TONE_DIRECTION[tone] : "", delivery ? `Delivery: ${delivery}.` : ""].filter(Boolean).join(" ");
    }

    async speak(request: SpeechRequest): Promise<Speech> {
        const body = await this.call<{ audio: string; durationMs: number; words?: Word[] }>("POST", "/speak",
            { text: request.text, voice: request.voice, instruct: this.direction(request) }, 180_000);
        return { audio: Buffer.from(body.audio, "base64"), durationMs: body.durationMs, words: body.words ?? [] };
    }

    /** Generate a voice from a description; the sample can be kept as a custom voice */
    design(description: string, text?: string) {
        return this.call<{ draft: string; audio: string; durationMs: number; text: string }>("POST", "/design", { description, text }, 180_000);
    }

    async keep(voice: NewVoice) {
        const saved = await this.call<{ id: string; name: string }>("POST", "/voices", voice, 120_000);
        this.health = null;
        return saved;
    }

    async forget(id: string) {
        const deleted = await this.call<{ deleted: string }>("DELETE", `/voices/${encodeURIComponent(id)}`, undefined, 10_000);
        this.health = null;
        return deleted;
    }

    private async call<T>(method: string, path: string, payload: unknown, timeoutMs: number): Promise<T> {
        let res: Response;
        try {
            res = await (this.options.fetch ?? fetch)(`${this.url}${path}`, {
                method,
                headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
                body: payload === undefined ? undefined : JSON.stringify(payload),
                signal: AbortSignal.timeout(timeoutMs),
            });
        } catch (err) {
            if (err instanceof Error && err.name === "TimeoutError") throw new Error("The local voice server took too long to answer");
            this.health = null;
            throw new VoiceUnavailableError(NOT_RUNNING);
        }
        const body = await res.json().catch(() => ({})) as T & { error?: string };
        if (res.status === 503) throw new VoiceUnavailableError(body.error ?? "The local voice server isn't ready");
        if (!res.ok) throw new VoiceServerError(res.status, body.error ?? `Voice server error ${res.status}`);
        return body;
    }
}
