import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GameRecord, VoiceManifest, speechText, spokenLines } from "../engine";

export interface Voice {
    id: string;
    name: string;
}

/**
 * ElevenLabs default voices that work on every plan, including free (checked October 2026 - library voices
 * such as Rachel need a paid plan via the API). Override with ELEVENLABS_VOICES / ELEVENLABS_NARRATOR.
 */
export const DEFAULT_VOICES: Voice[] = [
    { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah" },
    { id: "JBFqnCBsd6RMkjVDRZzb", name: "George" },
    { id: "FGY2WhTYpPnrIDTdsKH5", name: "Laura" },
    { id: "IKne3meq5aSn9XLyUdCD", name: "Charlie" },
    { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica" },
    { id: "nPczCjzI2devNBz1zQrb", name: "Brian" },
    { id: "pFZP5JQG7iQjIQuC4Bku", name: "Lily" },
    { id: "N2lVS1w4EtoT3dr4eOWO", name: "Callum" },
    { id: "XrExE9yKIg1WjnnlVkGX", name: "Matilda" },
    { id: "cjVigY5qzO86Huf0OWal", name: "Eric" },
];
export const DEFAULT_NARRATOR: Voice = { id: "onwK4e9ZLuTAKqWW03F9", name: "Daniel" };

/** Voices from the environment (comma-separated IDs), falling back to the defaults */
export function configuredVoices(env: NodeJS.ProcessEnv = process.env): { pool: Voice[]; narrator: Voice } {
    const ids = (env.ELEVENLABS_VOICES ?? "").split(",").map(s => s.trim()).filter(id => /^\w+$/.test(id));
    const pool = ids.length ? ids.map(id => DEFAULT_VOICES.find(v => v.id === id) ?? { id, name: id }) : DEFAULT_VOICES;
    const narratorId = env.ELEVENLABS_NARRATOR?.trim();
    const narrator = narratorId && /^\w+$/.test(narratorId) ? { id: narratorId, name: narratorId } : DEFAULT_NARRATOR;
    return { pool, narrator };
}

export interface VoiceClip {
    id: string;
    voice: string;
    model: string;
    /** The text as spoken (emoji removed) */
    text: string;
    durationMs: number;
    /** Word timings from the provider's character alignment, for lip sync and highlighting */
    words: Array<{ text: string; startMs: number; endMs: number }>;
    createdAt: string;
}

interface Alignment {
    characters: string[];
    character_start_times_seconds: number[];
    character_end_times_seconds: number[];
}

/** Group character timings into word timings */
export function wordsFromAlignment(alignment: Alignment): VoiceClip["words"] {
    const words: VoiceClip["words"] = [];
    let current: { text: string; startMs: number; endMs: number } | null = null;
    alignment.characters.forEach((ch, i) => {
        const start = Math.round(alignment.character_start_times_seconds[i] * 1000);
        const end = Math.round(alignment.character_end_times_seconds[i] * 1000);
        if (/\s/.test(ch)) {
            if (current) words.push(current);
            current = null;
        } else if (current) {
            current.text += ch;
            current.endMs = end;
        } else {
            current = { text: ch, startMs: start, endMs: end };
        }
    });
    if (current) words.push(current);
    return words;
}

/**
 * Text-to-speech with timing, generated only when asked for and cached on disk by
 * (model, voice, text) - so replaying a game you've already heard costs nothing.
 */
export class VoiceService {
    private readonly inFlight = new Map<string, Promise<VoiceClip>>();
    readonly model: string;

    readonly pool: Voice[];
    readonly narrator: Voice;

    constructor(
        private readonly dir: string,
        private readonly options: { apiKey?: string; model?: string; fetch?: typeof fetch; pool?: Voice[]; narrator?: Voice } = {},
    ) {
        this.model = options.model || "eleven_turbo_v2_5";
        const configured = configuredVoices();
        this.pool = options.pool ?? configured.pool;
        this.narrator = options.narrator ?? configured.narrator;
        mkdirSync(dir, { recursive: true });
    }

    get poolIds(): string[] {
        return this.pool.map(v => v.id);
    }

    get available(): boolean {
        return !!this.options.apiKey;
    }

    clipId(text: string, voice: string): string {
        return createHash("sha256").update(`${this.model}|${voice}|${speechText(text)}`).digest("hex").slice(0, 24);
    }

    private file(id: string, ext: "mp3" | "json"): string {
        if (!/^[a-f0-9]{24}$/.test(id)) throw new Error("Invalid clip ID");
        return join(this.dir, `${id}.${ext}`);
    }

    getClip(id: string): VoiceClip | undefined {
        try {
            const path = this.file(id, "json");
            return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
        } catch {
            return undefined;
        }
    }

    audioPath(id: string): string | undefined {
        try {
            const path = this.file(id, "mp3");
            return existsSync(path) ? path : undefined;
        } catch {
            return undefined;
        }
    }

    /** Characters a set of lines would bill, and how many are already cached */
    estimate(lines: Array<{ text: string; voice: string }>): { lines: number; characters: number; cached: number; uncachedCharacters: number } {
        let characters = 0, cached = 0, uncachedCharacters = 0;
        for (const line of lines) {
            const n = speechText(line.text).length;
            characters += n;
            if (this.getClip(this.clipId(line.text, line.voice))) cached++;
            else uncachedCharacters += n;
        }
        return { lines: lines.length, characters, cached, uncachedCharacters };
    }

    /** Get (or make) the clip for one line */
    async line(text: string, voice: string): Promise<VoiceClip> {
        const spoken = speechText(text).slice(0, 1000);
        if (!spoken) throw new Error("Nothing to say");
        if (!/^\w+$/.test(voice)) throw new Error("Invalid voice");
        const id = this.clipId(text, voice);
        const cached = this.getClip(id);
        if (cached) return cached;
        if (!this.available) throw new Error("Voices need ELEVENLABS_API_KEY in .env");

        let pending = this.inFlight.get(id);
        if (!pending) {
            pending = this.generate(id, spoken, voice).finally(() => this.inFlight.delete(id));
            this.inFlight.set(id, pending);
        }
        return pending;
    }

    private async generate(id: string, text: string, voice: string): Promise<VoiceClip> {
        const fetchImpl = this.options.fetch ?? fetch;
        const response = await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "xi-api-key": this.options.apiKey! },
            body: JSON.stringify({ text, model_id: this.model, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
        });
        if (!response.ok) throw new Error(`ElevenLabs error ${response.status}: ${(await response.text()).slice(0, 300)}`);
        const body = await response.json() as { audio_base64: string; alignment?: Alignment | null };

        const words = body.alignment ? wordsFromAlignment(body.alignment) : [];
        const ends = body.alignment?.character_end_times_seconds ?? [];
        const clip: VoiceClip = {
            id, voice, model: this.model, text,
            durationMs: Math.round((ends[ends.length - 1] ?? 0) * 1000),
            words,
            createdAt: new Date().toISOString(),
        };
        writeFileSync(this.file(id, "mp3"), Buffer.from(body.audio_base64, "base64"));
        writeFileSync(this.file(id, "json"), JSON.stringify(clip));
        return clip;
    }

    /** The voice a seat speaks with (records from before voices were stored fall back to seat order) */
    voiceFor(record: GameRecord, speakerId: string | null): string {
        if (speakerId === null) return this.narrator.id;
        const index = record.seats.findIndex(s => s.id === speakerId);
        return record.seats[index]?.voice ?? this.poolIds[Math.max(0, index) % this.pool.length];
    }

    linesFor(record: GameRecord) {
        return spokenLines(record.events).map(line => ({ ...line, voice: this.voiceFor(record, line.speakerId) }));
    }

    /** Voice every spoken line of a replay (a few at a time) and describe the result */
    async track(record: GameRecord, onProgress?: (done: number, total: number) => void): Promise<VoiceManifest> {
        const lines = this.linesFor(record);
        const manifest: VoiceManifest = { provider: "elevenlabs", model: this.model, narratorVoice: this.narrator.id, createdAt: new Date().toISOString(), lines: {} };
        let done = 0;
        const queue = [...lines];
        const worker = async () => {
            for (let line = queue.shift(); line; line = queue.shift()) {
                const clip = await this.line(line.text, line.voice);
                manifest.lines[line.seq] = { clipId: clip.id, voice: line.voice, speakerId: line.speakerId, text: clip.text, durationMs: clip.durationMs, ...(line.tone ? { tone: line.tone } : {}) };
                onProgress?.(++done, lines.length);
            }
        };
        await Promise.all(Array.from({ length: Math.min(4, lines.length) }, worker));
        return manifest;
    }
}
