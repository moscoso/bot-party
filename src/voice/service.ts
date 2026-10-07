import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GameRecord, Tone, VoiceManifest, speechText, spokenLines } from "../engine";
import { ElevenLabsEngine, ElevenLabsOptions } from "./elevenlabs";
import { VoiceEngine, VoiceProviderId, VoiceUnavailableError, Word, isVoiceProvider } from "./engine";
import { QwenEngine, QwenOptions } from "./qwen";

export interface VoiceClip {
    id: string;
    /** Missing on clips made before there was a choice (ElevenLabs) */
    provider?: VoiceProviderId;
    voice: string;
    model: string;
    /** The text as spoken (emoji removed) */
    text: string;
    tone?: Tone;
    /** The player's own actor's note for the line */
    delivery?: string;
    /** The performance direction it was spoken with (Qwen3-TTS) */
    direction?: string;
    durationMs: number;
    /** Word timings for lip sync and highlighting */
    words: Word[];
    createdAt: string;
}

/** How to voice a line: with which provider, in which tone and delivery, and whether the narrator says it */
export interface LineOptions {
    provider?: VoiceProviderId;
    tone?: Tone;
    delivery?: string;
    narrator?: boolean;
    /** A player’s thought, voiced quietly to themselves (only all-seeing viewers hear thoughts) */
    aside?: boolean;
}

export interface VoiceServiceOptions {
    /** For requests that don't name one (default Qwen3-TTS: nothing is billed unless you pick ElevenLabs) */
    provider?: VoiceProviderId;
    elevenlabs?: ElevenLabsOptions;
    qwen?: QwenOptions;
}

/**
 * Text-to-speech with timing, generated only when asked for and cached on disk by (model, voice, text and,
 * where it changes the audio, the direction) - so replaying a game you've already heard costs nothing.
 */
export class VoiceService {
    readonly engines: { qwen: QwenEngine; elevenlabs: ElevenLabsEngine };
    readonly provider: VoiceProviderId;
    private readonly inFlight = new Map<string, Promise<VoiceClip>>();

    constructor(private readonly dir: string, options: VoiceServiceOptions = {}) {
        this.engines = { qwen: new QwenEngine(options.qwen), elevenlabs: new ElevenLabsEngine(options.elevenlabs) };
        this.provider = options.provider ?? "qwen";
        mkdirSync(dir, { recursive: true });
    }

    /** The engine for a request: the one named, else the default */
    engine(provider?: unknown): VoiceEngine {
        return this.engines[isVoiceProvider(provider) ? provider : this.provider];
    }

    /** Voices new games hand their seats (the default provider's) */
    get poolIds(): string[] {
        return this.engine().pool.map(v => v.id);
    }

    /** Every provider with its status and voices, for the UI */
    async summary() {
        const providers = await Promise.all(Object.values(this.engines).map(async (engine: VoiceEngine) => {
            const status = await engine.status();
            return [engine.id, {
                label: engine.label, model: engine.model, billed: engine.billed, ...status,
                pool: engine.pool, narrator: engine.narrator, voices: engine.voices(),
            }] as const;
        }));
        return { provider: this.provider, providers: Object.fromEntries(providers) };
    }

    clipId(text: string, voice: string, options: LineOptions = {}): string {
        const engine = this.engine(options.provider);
        const direction = engine.direction({ text, voice, tone: options.tone, delivery: options.delivery, narrator: options.narrator, aside: options.aside });
        const key = `${engine.model}|${voice}|${speechText(text)}${direction ? `|${direction}` : ""}`;
        return createHash("sha256").update(key).digest("hex").slice(0, 24);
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

    /** Characters a set of lines would bill (if the provider bills), and how many lines are already cached */
    estimate(lines: Array<{ text: string; voice: string; tone?: Tone; delivery?: string; narrator?: boolean }>, provider?: VoiceProviderId) {
        let characters = 0, cached = 0, uncachedCharacters = 0;
        for (const line of lines) {
            const n = speechText(line.text).length;
            characters += n;
            if (this.getClip(this.clipId(line.text, line.voice, { provider, tone: line.tone, delivery: line.delivery, narrator: line.narrator }))) cached++;
            else uncachedCharacters += n;
        }
        return { lines: lines.length, characters, cached, uncachedCharacters };
    }

    /** Get (or make) the clip for one line */
    async line(text: string, voice: string, options: LineOptions = {}): Promise<VoiceClip> {
        const engine = this.engine(options.provider);
        const spoken = speechText(text).slice(0, 1000);
        if (!spoken) throw new Error("Nothing to say");
        if (!/^\w+$/.test(voice)) throw new Error("Invalid voice");
        const id = this.clipId(text, voice, options);
        const cached = this.getClip(id);
        if (cached) return cached;

        let pending = this.inFlight.get(id);
        if (!pending) {
            pending = this.generate(engine, id, spoken, voice, options).finally(() => this.inFlight.delete(id));
            this.inFlight.set(id, pending);
        }
        return pending;
    }

    private async generate(engine: VoiceEngine, id: string, text: string, voice: string, options: LineOptions): Promise<VoiceClip> {
        const status = await engine.status();
        if (!status.available) throw new VoiceUnavailableError(status.reason ?? `${engine.label} isn't available`);
        const request = { text, voice, tone: options.tone, delivery: options.delivery, narrator: options.narrator, aside: options.aside };
        const speech = await engine.speak(request);
        const direction = engine.direction(request);
        const clip: VoiceClip = {
            id, provider: engine.id, voice, model: engine.model, text,
            ...(options.tone ? { tone: options.tone } : {}), ...(options.delivery ? { delivery: options.delivery } : {}), ...(direction ? { direction } : {}),
            durationMs: speech.durationMs, words: speech.words, createdAt: new Date().toISOString(),
        };
        writeFileSync(this.file(id, "mp3"), speech.audio);
        writeFileSync(this.file(id, "json"), JSON.stringify(clip));
        return clip;
    }

    /**
     * The voice a seat speaks with: the one it was given when the game started if this provider has it,
     * else its seat's voice in this provider's pool (older replays, or a game started with the other provider)
     */
    resolveVoice(stored: string | undefined, seatIndex: number, provider?: VoiceProviderId): string {
        const engine = this.engine(provider);
        if (stored && engine.accepts(stored)) return stored;
        return engine.pool[Math.max(0, seatIndex) % engine.pool.length].id;
    }

    voiceFor(record: GameRecord, speakerId: string | null, provider?: VoiceProviderId): string {
        if (speakerId === null) return this.engine(provider).narrator.id;
        const index = record.seats.findIndex(s => s.id === speakerId);
        return this.resolveVoice(record.seats[index]?.voice, index, provider);
    }

    linesFor(record: GameRecord, provider?: VoiceProviderId) {
        return spokenLines(record.events).map(line => ({
            ...line, voice: this.voiceFor(record, line.speakerId, provider), narrator: line.speakerId === null,
        }));
    }

    /** Voice every spoken line of a replay (a few at a time) and describe the result */
    async track(record: GameRecord, options: { provider?: VoiceProviderId; onProgress?: (done: number, total: number) => void } = {}): Promise<VoiceManifest> {
        const engine = this.engine(options.provider);
        const lines = this.linesFor(record, engine.id);
        const manifest: VoiceManifest = { provider: engine.id, model: engine.model, narratorVoice: engine.narrator.id, createdAt: new Date().toISOString(), lines: {} };
        let done = 0;
        const queue = [...lines];
        const worker = async () => {
            for (let line = queue.shift(); line; line = queue.shift()) {
                const clip = await this.line(line.text, line.voice, { provider: engine.id, tone: line.tone, delivery: line.delivery, narrator: line.narrator });
                manifest.lines[line.seq] = { clipId: clip.id, voice: line.voice, speakerId: line.speakerId, text: clip.text, durationMs: clip.durationMs, ...(line.tone ? { tone: line.tone } : {}), ...(line.delivery ? { delivery: line.delivery } : {}) };
                options.onProgress?.(++done, lines.length);
            }
        };
        // A local GPU makes one line at a time anyway; a cloud API can take a few at once
        await Promise.all(Array.from({ length: Math.min(engine.billed ? 4 : 2, lines.length) }, worker));
        return manifest;
    }
}

/** Voices new games hand their seats, by the same rule as the server (for the CLI and batch runs) */
export function defaultVoicePool(env: NodeJS.ProcessEnv = process.env): string[] {
    const provider = isVoiceProvider(env.VOICE_PROVIDER) ? env.VOICE_PROVIDER : "qwen";
    return (provider === "qwen" ? new QwenEngine() : new ElevenLabsEngine()).pool.map(v => v.id);
}
