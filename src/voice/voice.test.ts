import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MockAIProvider, formatResponder } from "../__tests__/mocks/provider.mock";
import { GameSession, spokenLines } from "../engine";
import { createOnuw } from "../games/onuw";
import { createApp } from "../server/app";
import { DEFAULT_NARRATOR, DEFAULT_VOICES, VoiceService, configuredVoices, wordsFromAlignment } from "./service";

const VOICE_IDS = DEFAULT_VOICES.map(v => v.id);

/** Stand-in for ElevenLabs' with-timestamps endpoint: 50ms per character */
function fakeElevenLabs() {
    const calls: Array<{ url: string; text: string }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
        const { text } = JSON.parse(String(init.body));
        calls.push({ url, text });
        const characters = [...text];
        return new Response(JSON.stringify({
            audio_base64: Buffer.from(`mp3:${text}`).toString("base64"),
            alignment: {
                characters,
                character_start_times_seconds: characters.map((_, i) => i * 0.05),
                character_end_times_seconds: characters.map((_, i) => (i + 1) * 0.05),
            },
        }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;
    return { calls, fetch: fetchImpl };
}

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "voice-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("VoiceService", () => {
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
        const voices = new VoiceService(dir, { apiKey: "test", fetch: eleven.fetch });
        const [a, b] = await Promise.all([voices.line("🎉 Hello there", VOICE_IDS[0]), voices.line("Hello there", VOICE_IDS[0])]);
        expect(eleven.calls).toHaveLength(1);
        expect(eleven.calls[0].text).toBe("Hello there");
        expect(eleven.calls[0].url).toContain(`/text-to-speech/${VOICE_IDS[0]}/with-timestamps`);
        expect(a).toEqual(b);
        expect(a.durationMs).toBe(550);
        expect(a.words.map(w => w.text)).toEqual(["Hello", "there"]);
        expect(readFileSync(voices.audioPath(a.id)!, "utf8")).toBe("mp3:Hello there");

        // A different voice is a different clip; a cached one is free even without a key
        await voices.line("Hello there", VOICE_IDS[1]);
        expect(eleven.calls).toHaveLength(2);
        const offline = new VoiceService(dir, {});
        expect(offline.available).toBe(false);
        expect((await offline.line("Hello there", VOICE_IDS[0])).id).toBe(a.id);
        await expect(offline.line("Something new", VOICE_IDS[0])).rejects.toThrow(/ELEVENLABS_API_KEY/);
    });

    it("voices a whole replay with each seat's voice and a narrator", async () => {
        const session = new GameSession({
            game: createOnuw(),
            seats: [{ kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }, { kind: "ai", provider: "google" }],
            config: { deck: "beginner", dayRounds: 1, reactionFrequency: "always" },
            voicePool: VOICE_IDS,
            createProvider: () => new MockAIProvider(formatResponder()),
        });
        const record = (await session.run())!;
        const eleven = fakeElevenLabs();
        const voices = new VoiceService(dir, { apiKey: "test", fetch: eleven.fetch });

        const lines = voices.linesFor(record);
        expect(lines.length).toBe(spokenLines(record.events).length);
        expect(voices.estimate(lines).cached).toBe(0);

        const manifest = await voices.track(record);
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

describe("voice API", () => {
    it("serves lines, clips and replay voice tracks", async () => {
        const eleven = fakeElevenLabs();
        const app = createApp({
            dataDir: dir,
            publicDir: join(process.cwd(), "public"),
            createProvider: () => new MockAIProvider(formatResponder()),
            voice: { apiKey: "test", fetch: eleven.fetch },
        });
        await new Promise<void>(r => app.server.listen(0, r));
        const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
        const post = (path: string, body: unknown) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(r => r.json());
        try {
            const info = await fetch(`${base}/api/voices`).then(r => r.json());
            expect(info.available).toBe(true);
            expect(info.pool.length).toBeGreaterThan(3);

            const clip = await post("/api/voice/line", { text: "Nice try, wolf.", voice: info.pool[0].id });
            expect(clip.url).toMatch(/^\/api\/voice\/[a-f0-9]{24}\.mp3$/);
            expect(await fetch(base + clip.url).then(r => r.text())).toBe("mp3:Nice try, wolf.");
            expect((await fetch(base + clip.url.replace(".mp3", ".json")).then(r => r.json())).words).toHaveLength(3);

            // Play a game, then voice its replay
            const session = app.sessions.create({ gameType: "onuw", seats: [{ kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }, { kind: "ai", provider: "google" }], config: { dayRounds: 1, reactionFrequency: "never" } });
            await new Promise<void>(resolve => session.subscribe({ kind: "omniscient" }, e => { if (e.type === "session.ended") setTimeout(resolve, 20); }));
            const recordId = app.sessions.info(session.id).recordId!;
            expect(app.records.get(recordId)!.seats.every(s => s.voice)).toBe(true);

            const before = await fetch(`${base}/api/replays/${recordId}/voice`).then(r => r.json());
            expect(before.manifest).toBeNull();
            expect(before.estimate.lines).toBeGreaterThan(0);
            const manifest = await post(`/api/replays/${recordId}/voice`, {});
            expect(Object.keys(manifest.lines)).toHaveLength(before.estimate.lines);
            expect((await fetch(`${base}/api/replays/${recordId}`).then(r => r.json())).record.voice.model).toBe("eleven_turbo_v2_5");
        } finally {
            app.server.closeAllConnections();
            await new Promise(r => app.server.close(r));
        }
    });

    it("says clearly when no ElevenLabs key is set", async () => {
        const app = createApp({ dataDir: dir, publicDir: join(process.cwd(), "public"), voice: {} });
        await new Promise<void>(r => app.server.listen(0, r));
        const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
        try {
            expect((await fetch(`${base}/api/voices`).then(r => r.json())).available).toBe(false);
            const res = await fetch(`${base}/api/voice/line`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "hi", voice: VOICE_IDS[0] }) });
            expect(res.status).toBe(503);
        } finally {
            app.server.closeAllConnections();
            await new Promise(r => app.server.close(r));
        }
    });
});

describe("voice configuration", () => {
    it("uses free-tier defaults unless .env picks voices", () => {
        expect(configuredVoices({}).pool).toEqual(DEFAULT_VOICES);
        const custom = configuredVoices({ ELEVENLABS_VOICES: "abc123, JBFqnCBsd6RMkjVDRZzb, bad id!", ELEVENLABS_NARRATOR: "narr8" });
        expect(custom.pool).toEqual([{ id: "abc123", name: "abc123" }, { id: "JBFqnCBsd6RMkjVDRZzb", name: "George" }]);
        expect(custom.narrator).toEqual({ id: "narr8", name: "narr8" });
    });
});
