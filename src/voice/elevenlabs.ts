import type { EngineStatus, Speech, SpeechRequest, Voice, VoiceEngine, Word } from "./engine";

/**
 * ElevenLabs default voices that work on every plan, including free (checked October 2026 - library voices
 * such as Rachel need a paid plan via the API). Override with ELEVENLABS_VOICES / ELEVENLABS_NARRATOR.
 */
export const DEFAULT_VOICES: Voice[] = [
    { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah", gender: "female" },
    { id: "JBFqnCBsd6RMkjVDRZzb", name: "George", gender: "male" },
    { id: "FGY2WhTYpPnrIDTdsKH5", name: "Laura", gender: "female" },
    { id: "IKne3meq5aSn9XLyUdCD", name: "Charlie", gender: "male" },
    { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica", gender: "female" },
    { id: "nPczCjzI2devNBz1zQrb", name: "Brian", gender: "male" },
    { id: "pFZP5JQG7iQjIQuC4Bku", name: "Lily", gender: "female" },
    { id: "N2lVS1w4EtoT3dr4eOWO", name: "Callum", gender: "male" },
    { id: "XrExE9yKIg1WjnnlVkGX", name: "Matilda", gender: "female" },
    { id: "cjVigY5qzO86Huf0OWal", name: "Eric", gender: "male" },
];
export const DEFAULT_NARRATOR: Voice = { id: "onwK4e9ZLuTAKqWW03F9", name: "Daniel", gender: "male" };

/** Voices from the environment (comma-separated IDs), falling back to the defaults */
export function configuredVoices(env: NodeJS.ProcessEnv = process.env): { pool: Voice[]; narrator: Voice } {
    const ids = (env.ELEVENLABS_VOICES ?? "").split(",").map(s => s.trim()).filter(id => /^\w+$/.test(id));
    const pool = ids.length ? ids.map(id => DEFAULT_VOICES.find(v => v.id === id) ?? { id, name: id }) : DEFAULT_VOICES;
    const narratorId = env.ELEVENLABS_NARRATOR?.trim();
    const narrator = narratorId && /^\w+$/.test(narratorId) ? { id: narratorId, name: narratorId } : DEFAULT_NARRATOR;
    return { pool, narrator };
}

interface Alignment {
    characters: string[];
    character_start_times_seconds: number[];
    character_end_times_seconds: number[];
}

/** Group character timings into word timings */
export function wordsFromAlignment(alignment: Alignment): Word[] {
    const words: Word[] = [];
    let current: Word | null = null;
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

export interface ElevenLabsOptions {
    apiKey?: string;
    model?: string;
    fetch?: typeof fetch;
    pool?: Voice[];
    narrator?: Voice;
}

/** ElevenLabs' text-to-speech with character timings. Every new line is billed by character. */
export class ElevenLabsEngine implements VoiceEngine {
    readonly id = "elevenlabs" as const;
    readonly label = "ElevenLabs";
    readonly billed = true;
    readonly model: string;
    readonly pool: Voice[];
    readonly narrator: Voice;

    constructor(private readonly options: ElevenLabsOptions = {}) {
        this.model = options.model || "eleven_turbo_v2_5";
        const configured = configuredVoices();
        this.pool = options.pool ?? configured.pool;
        this.narrator = options.narrator ?? configured.narrator;
    }

    async status(): Promise<EngineStatus> {
        return this.options.apiKey ? { available: true } : { available: false, reason: "Voices need ELEVENLABS_API_KEY in .env" };
    }

    voices(): Voice[] {
        return [...this.pool, this.narrator].filter((v, i, all) => all.findIndex(w => w.id === v.id) === i);
    }

    /** ElevenLabs voice IDs are 20 letters and digits */
    accepts(voice: string): boolean {
        return /^[A-Za-z0-9]{20}$/.test(voice) || this.voices().some(v => v.id === voice);
    }

    direction(): string {
        return "";
    }

    async speak({ text, voice }: SpeechRequest): Promise<Speech> {
        const fetchImpl = this.options.fetch ?? fetch;
        const response = await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "xi-api-key": this.options.apiKey! },
            body: JSON.stringify({ text, model_id: this.model, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
        });
        if (!response.ok) throw new Error(`ElevenLabs error ${response.status}: ${(await response.text()).slice(0, 300)}`);
        const body = await response.json() as { audio_base64: string; alignment?: Alignment | null };
        const ends = body.alignment?.character_end_times_seconds ?? [];
        return {
            audio: Buffer.from(body.audio_base64, "base64"),
            durationMs: Math.round((ends[ends.length - 1] ?? 0) * 1000),
            words: body.alignment ? wordsFromAlignment(body.alignment) : [],
        };
    }
}
