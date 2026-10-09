import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MockAIProvider, formatResponder } from "../__tests__/mocks/provider.mock";
import { GameSession, Seat, assignVoices, spokenLines } from "../engine";
import { createOnuw } from "../games/onuw";
import { createApp } from "../server/app";
import { DEFAULT_NARRATOR, DEFAULT_VOICES, configuredVoices, wordsFromAlignment } from "./elevenlabs";
import { VoiceUnavailableError } from "./engine";
import { ASIDE_DIRECTION, NARRATOR_DIRECTION, QWEN_PRESETS, TONE_DIRECTION } from "./qwen";
import { VoiceService } from "./service";

const VOICE_IDS = DEFAULT_VOICES.map(v => v.id);
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Stand-in for ElevenLabs' with-timestamps endpoint: 50ms per character */
function fakeElevenLabs() {
    const calls: Array<{ url: string; text: string }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
        const { text } = JSON.parse(String(init.body));
        calls.push({ url, text });
        const characters = [...text];
        return json(200, {
            audio_base64: Buffer.from(`mp3:${text}`).toString("base64"),
            alignment: {
                characters,
                character_start_times_seconds: characters.map((_, i) => i * 0.05),
                character_end_times_seconds: characters.map((_, i) => (i + 1) * 0.05),
            },
        });
    }) as unknown as typeof fetch;
    return { calls, fetch: fetchImpl };
}

/** Stand-in for the local Qwen3-TTS voice server (tts-server/server.py): 300ms per word */
function fakeQwen(options: { ok?: boolean } = {}) {
    const calls: Array<{ method: string; path: string; body: any }> = [];
    const voices: Array<{ id: string; name: string }> = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
        const path = new URL(url).pathname;
        const method = init?.method ?? "GET";
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ method, path, body });
        if (path === "/health") return json(200, { ok: options.ok ?? true, status: options.ok === false ? "loading" : "ready", error: null, voices });
        if (path === "/speak") {
            if (!QWEN_PRESETS.some(v => v.id === body.voice) && !voices.some(v => v.id === body.voice)) return json(404, { error: `No voice "${body.voice}"` });
            const words = body.text.split(" ").map((text: string, i: number) => ({ text, startMs: i * 300, endMs: i * 300 + 250 }));
            return json(200, { audio: Buffer.from(`mp3:${body.voice}:${body.instruct}:${body.text}`).toString("base64"), durationMs: words.length * 300, words });
        }
        if (path === "/design") return json(200, { draft: "draft1", audio: Buffer.from("sample").toString("base64"), durationMs: 9000, text: "Well, well, well." });
        if (path === "/voices" && method === "POST") {
            if (body.draft !== "draft1" && !body.audio) return json(404, { error: "That design has expired: design it again" });
            voices.push({ id: body.id, name: body.name });
            return json(200, { id: body.id, name: body.name });
        }
        const deleting = path.match(/^\/voices\/(\w+)$/);
        if (deleting && method === "DELETE") {
            const index = voices.findIndex(v => v.id === deleting[1]);
            if (index < 0) return json(404, { error: "No such voice" });
            voices.splice(index, 1);
            return json(200, { deleted: deleting[1] });
        }
        return json(404, { error: "Not found" });
    }) as unknown as typeof fetch;
    return { calls, voices, fetch: fetchImpl };
}

/** A voice server that isn't running */
const qwenDown = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;

async function playOnuw(voicePool: string[]) {
    const session = new GameSession({
        game: createOnuw(),
        seats: [{ kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }, { kind: "ai", provider: "google" }],
        config: { deck: "beginner", dayRounds: 1, reactionFrequency: "always" },
        voicePool,
        createProvider: () => new MockAIProvider(formatResponder()),
    });
    return (await session.run())!;
}

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "voice-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("VoiceService with ElevenLabs", () => {
    it("turns character timings into word timings", () => {
        const words = wordsFromAlignment({
            characters: [..."Hi you"],
            character_start_times_seconds: [0, 0.1, 0.2, 0.3, 0.4, 0.5],
            character_end_times_seconds: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6],
        });
        expect(words).toEqual([{ text: "Hi", startMs: 0, endMs: 200 }, { text: "you", startMs: 300, endMs: 600 }]);
    });

    it("generates a line once, caches it on disk, and shares in-flight requests", async () => {
        const eleven = fakeElevenLabs();
        const voices = new VoiceService(dir, { provider: "elevenlabs", elevenlabs: { apiKey: "test", fetch: eleven.fetch }, qwen: { fetch: qwenDown } });
        const [a, b] = await Promise.all([voices.line("🎉 Hello there", VOICE_IDS[0]), voices.line("Hello there", VOICE_IDS[0])]);
        expect(eleven.calls).toHaveLength(1);
        expect(eleven.calls[0].text).toBe("Hello there");
        expect(eleven.calls[0].url).toContain(`/text-to-speech/${VOICE_IDS[0]}/with-timestamps`);
        expect(a).toEqual(b);
        expect(a.durationMs).toBe(550);
        expect(a.words.map(w => w.text)).toEqual(["Hello", "there"]);
        expect(readFileSync(voices.audioPath(a.id)!, "utf8")).toBe("mp3:Hello there");
        // Clips voiced before there was a second provider keep their cache keys
        expect(a.id).toBe(createHash("sha256").update(`eleven_turbo_v2_5|${VOICE_IDS[0]}|Hello there`).digest("hex").slice(0, 24));
        // ElevenLabs doesn't take direction, so neither the tone nor saying it as a thought changes the clip
        expect(voices.clipId("Hello there", VOICE_IDS[0], { tone: "anger" })).toBe(a.id);
        expect(voices.clipId("Hello there", VOICE_IDS[0], { aside: true })).toBe(a.id);

        // A different voice is a different clip; a cached one is free even without a key
        await voices.line("Hello there", VOICE_IDS[1]);
        expect(eleven.calls).toHaveLength(2);
        const offline = new VoiceService(dir, { provider: "elevenlabs", qwen: { fetch: qwenDown } });
        expect((await offline.engine().status()).available).toBe(false);
        expect((await offline.line("Hello there", VOICE_IDS[0])).id).toBe(a.id);
        await expect(offline.line("Something new", VOICE_IDS[0])).rejects.toThrow(/ELEVENLABS_API_KEY/);
    });

    it("voices a whole replay with each seat's voice and a narrator", async () => {
        const record = await playOnuw(VOICE_IDS);
        const eleven = fakeElevenLabs();
        const voices = new VoiceService(dir, { provider: "elevenlabs", elevenlabs: { apiKey: "test", fetch: eleven.fetch }, qwen: { fetch: qwenDown } });

        const lines = voices.linesFor(record);
        expect(lines.length).toBe(spokenLines(record.events).length);
        expect(voices.estimate(lines).cached).toBe(0);

        const manifest = await voices.track(record);
        expect(manifest.provider).toBe("elevenlabs");
        expect(Object.keys(manifest.lines)).toHaveLength(lines.length);
        for (const entry of Object.values(manifest.lines)) {
            const expected = entry.speakerId === null ? DEFAULT_NARRATOR.id : record.seats.find(s => s.id === entry.speakerId)!.voice;
            expect(entry.voice).toBe(expected);
            expect(entry.durationMs).toBeGreaterThan(0);
        }
        expect(voices.estimate(lines)).toMatchObject({ cached: lines.length, uncachedCharacters: 0 });
        const callsBefore = eleven.calls.length;
        await voices.track(record);
        expect(eleven.calls.length).toBe(callsBefore); // second pass is all cache hits
    });
});

describe("VoiceService with Qwen3-TTS", () => {
    it("is the default even with an ElevenLabs key (nothing is billed unless you pick it), and performs each line in its tone", async () => {
        const qwen = fakeQwen();
        const voices = new VoiceService(dir, { elevenlabs: { apiKey: "test" }, qwen: { fetch: qwen.fetch } });
        expect(voices.provider).toBe("qwen");

        const angry = await voices.line("You were awake last night!", "aiden", { tone: "anger" });
        expect(qwen.calls.find(c => c.path === "/speak")!.body).toEqual({ text: "You were awake last night!", voice: "aiden", instruct: TONE_DIRECTION.anger });
        expect(angry).toMatchObject({ provider: "qwen", voice: "aiden", tone: "anger", direction: TONE_DIRECTION.anger, durationMs: 1500 });
        expect(angry.words.map(w => w.text)).toEqual(["You", "were", "awake", "last", "night!"]);

        // The tone is part of the clip: the same words said calmly are a new clip
        const calm = await voices.line("You were awake last night!", "aiden");
        expect(calm.id).not.toBe(angry.id);
        expect(qwen.calls.filter(c => c.path === "/speak").at(-1)!.body.instruct).toBe("");
        await voices.line("The village wakes up.", "ryan", { narrator: true });
        expect(qwen.calls.filter(c => c.path === "/speak").at(-1)!.body.instruct).toBe(NARRATOR_DIRECTION);

        // The player's own actor's note joins the tone's direction, and makes its own clip
        const acted = await voices.line("You were awake last night!", "aiden", { tone: "anger", delivery: "mock outrage" });
        expect(qwen.calls.filter(c => c.path === "/speak").at(-1)!.body.instruct).toBe(`${TONE_DIRECTION.anger} Delivery: mock outrage.`);
        expect(acted).toMatchObject({ tone: "anger", delivery: "mock outrage" });
        expect(acted.id).not.toBe(angry.id);

        // A thought (an aside) is said quietly to themselves, whatever the tone, and is its own clip
        const aside = await voices.line("You were awake last night!", "aiden", { aside: true });
        expect(qwen.calls.filter(c => c.path === "/speak").at(-1)!.body.instruct).toBe(ASIDE_DIRECTION);
        expect(aside).toMatchObject({ voice: "aiden", direction: ASIDE_DIRECTION });
        expect([angry.id, calm.id, acted.id]).not.toContain(aside.id);

        // Cached lines play without asking the server again
        const speaks = qwen.calls.filter(c => c.path === "/speak").length;
        await voices.line("You were awake last night!", "aiden", { tone: "anger" });
        expect(qwen.calls.filter(c => c.path === "/speak").length).toBe(speaks);
    });

    it("gives a replay Qwen voices by seat when its seats were voiced by ElevenLabs", async () => {
        const record = await playOnuw(VOICE_IDS);
        const qwen = fakeQwen();
        const voices = new VoiceService(dir, { elevenlabs: { apiKey: "test" }, qwen: { fetch: qwen.fetch } });

        const manifest = await voices.track(record, { provider: "qwen" });
        const { pool, narrator } = voices.engines.qwen;
        expect(manifest).toMatchObject({ provider: "qwen", narratorVoice: narrator.id });
        for (const entry of Object.values(manifest.lines)) {
            const seat = record.seats.findIndex(s => s.id === entry.speakerId);
            expect(entry.voice).toBe(entry.speakerId === null ? narrator.id : pool[seat].id);
        }
        // The other way round, a seat's stored voice wins when the provider has it
        expect(voices.resolveVoice("vivian", 0, "qwen")).toBe("vivian");
        expect(voices.resolveVoice("vivian", 1, "elevenlabs")).toBe(VOICE_IDS[1]);
    });

    it("says so when the voice server isn't running", async () => {
        const voices = new VoiceService(dir, { qwen: { fetch: qwenDown } });
        expect(await voices.engine().status()).toEqual({ available: false, reason: expect.stringMatching(/npm run tts/) });
        await expect(voices.line("Hello", "ryan")).rejects.toBeInstanceOf(VoiceUnavailableError);
        const starting = new VoiceService(dir, { qwen: { fetch: fakeQwen({ ok: false }).fetch } });
        expect((await starting.engine().status()).reason).toMatch(/still starting/);
    });
});

describe("seat voices", () => {
    const seats = (voices: Array<string | undefined>): Seat[] => voices.map((voice, i) => ({ id: `p${i}`, name: `P${i}`, kind: "ai", ...(voice ? { voice } : {}) }));

    it("hands out the pool in seat order, around voices picked for a seat", () => {
        const plain = seats([undefined, undefined, undefined]);
        assignVoices(plain, ["a", "b", "c", "d"]);
        expect(plain.map(s => s.voice)).toEqual(["a", "b", "c"]);

        const picked = seats([undefined, "a", undefined]);
        assignVoices(picked, ["a", "b", "c"]);
        expect(picked.map(s => s.voice)).toEqual(["b", "a", "c"]);

        const crowded = seats([undefined, undefined, undefined]);
        assignVoices(crowded, ["a", "b"]);
        expect(crowded.map(s => s.voice)).toEqual(["a", "b", "a"]);
    });
});

describe("voice API", () => {
    async function start(voice: ConstructorParameters<typeof VoiceService>[1]) {
        const app = createApp({ dataDir: dir, publicDir: join(process.cwd(), "public"), createProvider: () => new MockAIProvider(formatResponder()), voice });
        await new Promise<void>(r => app.server.listen(0, r));
        const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
        const call = (method: string, path: string, body?: unknown) => fetch(base + path, {
            method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
        });
        const stop = async () => {
            app.server.closeAllConnections();
            await new Promise(r => app.server.close(r));
        };
        return { app, base, call, post: (path: string, body: unknown) => call("POST", path, body).then(r => r.json()), stop };
    }

    it("serves lines, clips and replay voice tracks", async () => {
        const eleven = fakeElevenLabs();
        const { app, base, post, stop } = await start({ provider: "elevenlabs", elevenlabs: { apiKey: "test", fetch: eleven.fetch }, qwen: { fetch: qwenDown } });
        try {
            const info = await fetch(`${base}/api/voices`).then(r => r.json());
            expect(info.provider).toBe("elevenlabs");
            expect(info.providers.elevenlabs).toMatchObject({ available: true, billed: true });
            expect(info.providers.qwen).toMatchObject({ available: false, billed: false, reason: expect.stringMatching(/npm run tts/) });
            expect(info.providers.elevenlabs.pool.length).toBeGreaterThan(3);

            const clip = await post("/api/voice/line", { text: "Nice try, wolf.", voice: info.providers.elevenlabs.pool[0].id });
            expect(clip.url).toMatch(/^\/api\/voice\/[a-f0-9]{24}\.mp3\?v=\w+$/);
            // Made now the first time, from the cache after that
            expect(clip.cached).toBe(false);
            expect((await post("/api/voice/line", { text: "Nice try, wolf.", voice: info.providers.elevenlabs.pool[0].id })).cached).toBe(true);
            expect(await fetch(base + clip.url).then(r => r.text())).toBe("mp3:Nice try, wolf.");
            expect((await fetch(base + clip.url.replace(".mp3", ".json")).then(r => r.json())).words).toHaveLength(3);
            // A seat's voice from the other provider falls back to its seat in this pool; the narrator has its own voice
            expect((await post("/api/voice/line", { text: "Hm.", voice: "vivian", seat: 2 })).voice).toBe(VOICE_IDS[2]);
            expect((await post("/api/voice/line", { text: "Night falls.", narrator: true })).voice).toBe(DEFAULT_NARRATOR.id);

            // Play a game with a voice picked for one seat, then voice its replay
            const session = app.sessions.create({ gameType: "onuw", seats: [{ kind: "ai", provider: "anthropic", voice: VOICE_IDS[5] }, { kind: "ai", provider: "openai" }, { kind: "ai", provider: "google" }], config: { dayRounds: 1, reactionFrequency: "never" } });
            await new Promise<void>(resolve => session.subscribe({ kind: "omniscient" }, e => { if (e.type === "session.ended") setTimeout(resolve, 20); }));
            const recordId = app.sessions.info(session.id).recordId!;
            expect(app.records.get(recordId)!.seats.map(s => s.voice)).toEqual([VOICE_IDS[5], VOICE_IDS[0], VOICE_IDS[1]]);

            const before = await fetch(`${base}/api/replays/${recordId}/voice`).then(r => r.json());
            expect(before).toMatchObject({ provider: "elevenlabs", billed: true, manifest: null });
            expect(before.estimate.lines).toBeGreaterThan(0);
            const manifest = await post(`/api/replays/${recordId}/voice`, {});
            expect(Object.keys(manifest.lines)).toHaveLength(before.estimate.lines);
            expect((await fetch(`${base}/api/replays/${recordId}`).then(r => r.json())).record.voice.model).toBe("eleven_turbo_v2_5");

            // A game started for Qwen3-TTS (picked before it starts) gets Qwen voices, whatever the server's default
            const local = app.sessions.create({ gameType: "onuw", seats: [{ kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }, { kind: "human" }], config: { dayRounds: 1, reactionFrequency: "never" }, voiceProvider: "qwen" });
            expect(local.seats.map(s => s.voice)).toEqual(app.voices.engines.qwen.pool.slice(0, 3).map(v => v.id));
            await post(`/api/sessions/${local.id}/cancel`, {});
        } finally {
            await stop();
        }
    });

    it("voices lines with Qwen3-TTS in their tone and manages custom voices", async () => {
        const qwen = fakeQwen();
        const { call, post, stop } = await start({ qwen: { fetch: qwen.fetch } });
        try {
            const { pool } = (await call("GET", "/api/voices").then(r => r.json())).providers.qwen;
            const clip = await post("/api/voice/line", { text: "I saw you!", seat: 1, tone: "anger", provider: "qwen" });
            expect(clip).toMatchObject({ provider: "qwen", voice: pool[1].id, direction: TONE_DIRECTION.anger });
            expect(qwen.calls.at(-1)!.body.instruct).toBe(TONE_DIRECTION.anger);
            // A player's thought, for all-seeing viewers, is voiced quietly as an aside
            expect(await post("/api/voice/line", { text: "I saw you!", seat: 1, aside: true, provider: "qwen" })).toMatchObject({ voice: pool[1].id, direction: ASIDE_DIRECTION });

            // Preloading asks which lines are voiced already, without making any
            const speaks = qwen.calls.filter(c => c.path === "/speak").length;
            const status = await post("/api/voice/status", { provider: "qwen", lines: [
                { text: "I saw you!", seat: 1, tone: "anger" }, { text: "I saw you!", seat: 1, tone: "fear" }, { text: "🌙 Night falls.", narrator: true },
            ] });
            expect(status).toMatchObject({ provider: "qwen", billed: false, available: true });
            expect(status.lines).toEqual([{ cached: true, characters: 10 }, { cached: false, characters: 10 }, { cached: false, characters: 12 }]);
            expect(qwen.calls.filter(c => c.path === "/speak").length).toBe(speaks);
            expect((await call("POST", "/api/voice/status", { lines: "nope" })).status).toBe(400);

            // Design a voice, keep it, speak with it, delete it
            expect(await post("/api/voices/design", { description: "A gravelly sea captain" })).toMatchObject({ draft: "draft1", durationMs: 9000 });
            expect(await post("/api/voices/custom", { id: "captain", name: "Captain", draft: "draft1" })).toEqual({ id: "captain", name: "Captain" });
            const info = await call("GET", "/api/voices").then(r => r.json());
            expect(info.providers.qwen.voices[0]).toMatchObject({ id: "captain", custom: true });
            expect((await post("/api/voice/line", { text: "Ahoy.", voice: "captain", provider: "qwen" })).voice).toBe("captain");
            expect((await call("DELETE", "/api/voices/custom/captain")).status).toBe(200);

            // The voice server's own answers keep their status; bad ids never reach it
            expect((await call("POST", "/api/voices/custom", { id: "ghost", name: "Ghost", draft: "old" })).status).toBe(404);
            expect((await call("POST", "/api/voices/custom", { id: "Not OK!", draft: "draft1" })).status).toBe(400);
            expect((await call("DELETE", "/api/voices/custom/captain")).status).toBe(404);
        } finally {
            await stop();
        }
    });

    it("answers 503 when a provider can't make new clips", async () => {
        const { call, stop } = await start({ provider: "elevenlabs", qwen: { fetch: qwenDown } });
        try {
            expect((await call("POST", "/api/voice/line", { text: "hi", voice: VOICE_IDS[0] })).status).toBe(503);
            const local = await call("POST", "/api/voice/line", { text: "hi", provider: "qwen" });
            expect(local.status).toBe(503);
            expect((await local.json()).error).toMatch(/npm run tts/);
        } finally {
            await stop();
        }
    });
});

describe("voice configuration", () => {
    it("uses free-tier defaults unless .env picks voices", () => {
        expect(configuredVoices({}).pool).toEqual(DEFAULT_VOICES);
        const custom = configuredVoices({ ELEVENLABS_VOICES: "abc123, JBFqnCBsd6RMkjVDRZzb, bad id!", ELEVENLABS_NARRATOR: "narr8" });
        expect(custom.pool).toEqual([{ id: "abc123", name: "abc123" }, { id: "JBFqnCBsd6RMkjVDRZzb", name: "George", gender: "male" }]);
        expect(custom.narrator).toEqual({ id: "narr8", name: "narr8" });
    });
});
