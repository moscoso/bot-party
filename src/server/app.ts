import { createServer, type Server } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import type { AIProvider, ProviderType } from "../agent/providers/types";
import { PROVIDERS, getAvailableProviders, getProviderCapabilities, isProviderType } from "../agent/providers";
import { DemoProvider } from "../agent/providers/demo.provider";
import { draftLocations } from "../content/drafts";
import { PersonalityStore } from "../content/personalities";
import { Seat, cleanDelivery, isTone, parseViewer, speechText } from "../engine";
import { GameRegistry, createRegistry } from "../games/registry";
import { LocationStore } from "../games/spyfall/locations";
import { TABLE_PRESETS } from "../games/table-presets";
import {
    LeaderboardBy, RecordStore, balanceReport, buildTranscript, estimateCost, generateRecap, leaderboard, overview,
} from "../records";
import { VoiceUnavailableError, isVoiceProvider } from "../voice/engine";
import { VoiceServerError } from "../voice/qwen";
import { VoiceService, VoiceServiceOptions } from "../voice/service";
import { HttpError, Router, sendJson } from "./http";
import { SessionManager } from "./sessions";

export interface AppOptions {
    /** Root folder for records and custom content (default: ./data) */
    dataDir: string;
    /** Folder with the web UI (default: ./public) */
    publicDir: string;
    /** Test hook: supply providers instead of calling real APIs */
    createProvider?: (seat: Seat) => AIProvider | undefined;
    maxRunning?: number;
    /** Demo mode: fake AI players, no API keys or costs */
    demo?: boolean;
    /** Text-to-speech settings (default: VOICE_PROVIDER, ELEVENLABS_* and QWEN_TTS_* from the environment) */
    voice?: VoiceServiceOptions;
}

export interface App {
    server: Server;
    sessions: SessionManager;
    records: RecordStore;
    registry: GameRegistry;
    locations: LocationStore;
    personalities: PersonalityStore;
    voices: VoiceService;
}

const MIME: Record<string, string> = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon",
};

/** Pick the provider for one-off AI jobs (recaps, drafts): the requested one, else the first with a key */
function pickProvider(requested: unknown, testHook: boolean): ProviderType {
    if (isProviderType(requested)) return requested;
    const available = testHook ? PROVIDERS : getAvailableProviders();
    const preferred = (["anthropic", "openai", "google"] as ProviderType[]).find(p => available.includes(p));
    if (!preferred) throw new HttpError(400, "No AI provider has an API key configured");
    return preferred;
}

export function createApp(options: AppOptions): App {
    if (options.demo && !options.createProvider) {
        options = { ...options, createProvider: seat => new DemoProvider(seat.provider) };
    }
    const capabilities = () => {
        const caps = getProviderCapabilities();
        if (options.demo) for (const p of Object.values(caps)) Object.assign(p, { configured: true, model: "demo" });
        return caps;
    };
    const locations = new LocationStore(join(options.dataDir, "content", "spyfall-locations.json"));
    const personalities = new PersonalityStore(join(options.dataDir, "content", "personalities.json"));
    const registry = createRegistry({ locations });
    const records = new RecordStore(join(options.dataDir, "games"), id => registry.get(id));
    const voices = new VoiceService(join(options.dataDir, "voice"), options.voice ?? {
        provider: isVoiceProvider(process.env.VOICE_PROVIDER) ? process.env.VOICE_PROVIDER : undefined,
        elevenlabs: { apiKey: process.env.ELEVENLABS_API_KEY, model: process.env.ELEVENLABS_MODEL },
    });
    const sessions = new SessionManager({ registry, records, personalities, createProvider: options.createProvider, maxRunning: options.maxRunning, voicePool: provider => voices.engine(provider).pool.map(v => v.id) });
    const testProvider = (seatName: string) => options.createProvider?.({ id: seatName, name: seatName, kind: "ai" });

    const router = new Router();

    // ---------------------------------------------------------------- providers, games, presets

    router.get("/api/health", () => {
        const available = options.demo ? PROVIDERS : getAvailableProviders();
        return { body: { ok: available.length > 0, demo: !!options.demo, availableProviders: available, providers: capabilities() } };
    });
    router.get("/api/providers", () => ({ body: capabilities() }));
    router.get("/api/presets", () => ({ body: TABLE_PRESETS }));

    router.get("/api/games", () => {
        const stats = overview(records.all()).byGame;
        return { body: registry.list().map(g => ({ ...registry.describe(g), stats: stats[g.id] ?? null })) };
    });
    router.get("/api/games/:id", req => {
        const game = registry.get(req.params.id);
        if (!game) throw new HttpError(404, "Unknown game");
        return { body: registry.describe(game) };
    });

    // ---------------------------------------------------------------- sessions

    router.post("/api/sessions", async req => {
        const session = sessions.create(await req.json());
        return { status: 201, body: sessions.info(session.id) };
    });
    router.get("/api/sessions", () => ({ body: sessions.list() }));
    router.get("/api/sessions/:id", req => ({ body: sessions.info(req.params.id) }));

    router.get("/api/sessions/:id/stream", req => {
        const session = sessions.get(req.params.id);
        const viewer = parseViewer(req.query.get("viewer"));
        const after = Number(req.raw.headers["last-event-id"] ?? req.query.get("after") ?? 0) || 0;
        req.res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
        req.res.write(": connected\n\n");
        const unsubscribe = session.subscribe(viewer, event => {
            req.res.write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`);
        }, { after });
        const heartbeat = setInterval(() => req.res.write(": ping\n\n"), 25_000);
        req.raw.on("close", () => {
            clearInterval(heartbeat);
            unsubscribe();
        });
    });

    router.get("/api/sessions/:id/decisions", req => ({
        body: sessions.get(req.params.id).pendingDecisions(req.query.get("player") ?? undefined),
    }));
    router.post("/api/sessions/:id/decisions/:decisionId", async req => {
        const { values } = await req.json();
        const result = sessions.get(req.params.id).submitDecision(req.params.decisionId, values ?? {});
        return result.ok ? { body: result } : { status: 422, body: { error: result.errors.join("; "), errors: result.errors } };
    });
    router.post("/api/sessions/:id/cancel", req => {
        sessions.get(req.params.id).cancel("Stopped by the host");
        return { body: { ok: true } };
    });

    // ---------------------------------------------------------------- replays

    router.get("/api/replays", req => {
        const q = req.query;
        return {
            body: records.query({
                game: q.get("game") || undefined,
                provider: q.get("provider") || undefined,
                model: q.get("model") || undefined,
                winner: q.get("winner") || undefined,
                q: q.get("q") || undefined,
                favorite: q.get("favorite") === "true",
                sort: (q.get("sort") as "recent" | "drama" | "rating" | "duration") || "recent",
                limit: Number(q.get("limit")) || undefined,
            }),
        };
    });
    router.get("/api/replays/:id", req => {
        const record = records.get(req.params.id);
        if (!record) throw new HttpError(404, "No such replay");
        return { body: { record, summary: records.summarize(record), cost: estimateCost(record) } };
    });
    router.get("/api/replays/:id/transcript", req => {
        const record = records.get(req.params.id);
        if (!record) throw new HttpError(404, "No such replay");
        const spoilers = req.query.get("spoilers") !== "false";
        return {
            text: buildTranscript(record, { spoilers, plans: req.query.get("plans") === "true" }),
            headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="${record.gameType}-${record.id}.md"` },
        };
    });
    router.post("/api/replays/:id/recap", async req => {
        const record = records.get(req.params.id);
        if (!record) throw new HttpError(404, "No such replay");
        const body = await req.json();
        const recap = await generateRecap(record, {
            provider: pickProvider(body.provider, !!options.createProvider),
            model: typeof body.model === "string" ? body.model : undefined,
            providerInstance: testProvider("Commentator"),
        });
        records.update(record.id, r => { r.recap = recap; });
        return { body: recap };
    });
    router.post("/api/replays/:id/meta", async req => {
        const body = await req.json();
        const updated = records.update(req.params.id, r => {
            const meta = { ...r.meta };
            if (body.rating === -1 || body.rating === 0 || body.rating === 1) meta.rating = body.rating;
            if (typeof body.favorite === "boolean") meta.favorite = body.favorite;
            if (Array.isArray(body.tags)) meta.tags = body.tags.filter((t: unknown) => typeof t === "string" && t.trim()).map((t: string) => t.trim().slice(0, 30)).slice(0, 10);
            r.meta = meta;
        });
        if (!updated) throw new HttpError(404, "No such replay");
        return { body: records.summarize(updated) };
    });

    // ---------------------------------------------------------------- stats

    const recordsFor = (game: string | null) => records.all().filter(r => !game || r.gameType === game);
    router.get("/api/stats/overview", req => ({ body: overview(recordsFor(req.query.get("game"))) }));
    router.get("/api/stats/leaderboard", req => {
        const by = (req.query.get("by") ?? "model") as LeaderboardBy;
        if (!["model", "provider", "personality", "team", "role"].includes(by)) throw new HttpError(400, "by must be model, provider, personality, team or role");
        return { body: leaderboard(recordsFor(req.query.get("game")), by) };
    });
    router.get("/api/stats/balance", req => {
        const game = req.query.get("game");
        if (!game) throw new HttpError(400, "game is required");
        return { body: balanceReport(recordsFor(game)) };
    });

    // ---------------------------------------------------------------- content: personalities and Spyfall locations

    router.get("/api/personalities", () => ({ body: personalities.all() }));
    router.post("/api/personalities", async req => {
        personalities.upsert(await req.json());
        return { status: 201, body: personalities.all() };
    });
    router.delete("/api/personalities/:id", req => {
        if (!personalities.remove(req.params.id)) throw new HttpError(404, "No custom personality with that ID");
        return { body: personalities.all() };
    });

    const locationBody = () => ({ builtIn: locations.builtIns(), custom: locations.custom() });
    router.get("/api/content/spyfall/locations", () => ({ body: locationBody() }));
    router.post("/api/content/spyfall/locations", async req => {
        const body = await req.json();
        locations.upsert(Array.isArray(body) ? body : [body]);
        return { status: 201, body: locationBody() };
    });
    router.delete("/api/content/spyfall/locations/:name", req => {
        if (!locations.remove(req.params.name)) throw new HttpError(404, "No custom location with that name");
        return { body: locationBody() };
    });
    router.post("/api/content/spyfall/locations/draft", async req => {
        const body = await req.json();
        const theme = typeof body.theme === "string" ? body.theme.trim().slice(0, 80) : "";
        if (!theme) throw new HttpError(400, "Give a theme, e.g. \"medieval fantasy\"");
        const drafts = await draftLocations({
            theme,
            count: Number(body.count) || 5,
            existingNames: locations.names(),
            provider: pickProvider(body.provider, !!options.createProvider),
            providerInstance: testProvider("Designer"),
        });
        return { body: drafts };
    });
    router.get("/api/content/spyfall/locations/export", () => ({
        text: JSON.stringify(locations.custom(), null, 2),
        headers: { "Content-Type": "application/json", "Content-Disposition": "attachment; filename=spyfall-locations.json" },
    }));

    // ---------------------------------------------------------------- voices (text to speech with timing, cached)

    /** Voice errors as HTTP: a provider that can't make clips is 503; the voice server's own answers keep their status */
    const voiceCall = async <T>(call: () => Promise<T>): Promise<T> => {
        try {
            return await call();
        } catch (err) {
            if (err instanceof VoiceUnavailableError) throw new HttpError(503, err.message);
            if (err instanceof VoiceServerError) throw new HttpError(err.status, err.message);
            throw err;
        }
    };
    const customVoiceId = (id: unknown) => {
        if (typeof id !== "string" || !/^[a-z][a-z0-9_]{1,31}$/.test(id)) throw new HttpError(400, "Voice id: 2-32 lowercase letters, digits or underscores, starting with a letter");
        return id;
    };

    router.get("/api/voices", async () => ({ body: await voices.summary() }));
    // A line for a seat (its voice from the game, and its seat number for older replays) or the narrator, with its tone and delivery
    /** A line as the browser asks for it ({ text, voice?, seat?, narrator?, tone?, delivery?, aside? }): its voice and how it's performed */
    const lineRequest = (line: any, provider: unknown) => {
        const engine = voices.engine(provider);
        const narrator = line.narrator === true;
        const voice = narrator ? engine.narrator.id
            : voices.resolveVoice(typeof line.voice === "string" ? line.voice : undefined, Number.isInteger(line.seat) ? line.seat : 0, engine.id);
        const options = { provider: engine.id, tone: isTone(line.tone) ? line.tone : undefined, delivery: cleanDelivery(line.delivery), narrator, aside: line.aside === true };
        return { engine, voice, options };
    };
    router.post("/api/voice/line", async req => {
        const body = await req.json();
        if (typeof body.text !== "string" || !body.text.trim()) throw new HttpError(400, "Missing text");
        const { voice, options } = lineRequest(body, body.provider);
        // Whether this line was voiced before (the audio details panel shows it)
        const cached = !!voices.getClip(voices.clipId(body.text, voice, options));
        const clip = await voiceCall(() => voices.line(body.text, voice, options));
        // Versioned, because the audio is cached as immutable: a clip made again (after its cache was cleared) gets a new URL
        return { body: { ...clip, cached, url: `/api/voice/${clip.id}.mp3?v=${Date.parse(clip.createdAt).toString(36)}` } };
    });
    // Which of a game's lines are voiced already (only the cache is checked, nothing is made), for preloading a replay
    router.post("/api/voice/status", async req => {
        const body = await req.json();
        if (!Array.isArray(body.lines)) throw new HttpError(400, "Missing lines");
        if (body.lines.length > 5000) throw new HttpError(400, "Too many lines (5000 at most)");
        const engine = voices.engine(body.provider);
        const status = await engine.status();
        return { body: {
            provider: engine.id, label: engine.label, billed: engine.billed, ...status,
            lines: body.lines.map((line: any) => {
                if (typeof line?.text !== "string" || !line.text.trim()) return { cached: false, characters: 0 };
                const { voice, options } = lineRequest(line, engine.id);
                return { cached: !!voices.getClip(voices.clipId(line.text, voice, options)), characters: speechText(line.text).length };
            }),
        } };
    });
    router.get("/api/voice/:file", req => {
        const [id, ext] = req.params.file.split(".");
        if (ext === "json") {
            const clip = voices.getClip(id);
            if (!clip) throw new HttpError(404, "No such clip");
            return { body: clip };
        }
        const path = ext === "mp3" ? voices.audioPath(id) : undefined;
        if (!path) throw new HttpError(404, "No such clip");
        req.res.writeHead(200, { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable" });
        req.res.end(readFileSync(path));
    });
    router.get("/api/replays/:id/voice", async req => {
        const record = records.get(req.params.id);
        if (!record) throw new HttpError(404, "No such replay");
        const engine = voices.engine(req.query.get("provider"));
        const status = await engine.status();
        return { body: {
            provider: engine.id, label: engine.label, billed: engine.billed, ...status,
            manifest: record.voice ?? null, estimate: voices.estimate(voices.linesFor(record, engine.id), engine.id),
        } };
    });
    router.post("/api/replays/:id/voice", async req => {
        const record = records.get(req.params.id);
        if (!record) throw new HttpError(404, "No such replay");
        const { provider } = await req.json();
        const manifest = await voiceCall(() => voices.track(record, { provider: voices.engine(provider).id }));
        records.update(record.id, r => { r.voice = manifest; });
        return { body: manifest };
    });

    // Custom voices (Qwen3-TTS): design one from a description and keep it, or clone a recording
    router.post("/api/voices/design", async req => {
        const { description, text } = await req.json();
        if (typeof description !== "string" || !description.trim()) throw new HttpError(400, "Describe the voice");
        return { body: await voiceCall(() => voices.engines.qwen.design(description.trim().slice(0, 500), typeof text === "string" && text.trim() ? text.trim().slice(0, 400) : undefined)) };
    });
    router.post("/api/voices/custom", async req => {
        const body = await req.json(30_000_000);
        const id = customVoiceId(body.id);
        const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 40) : id;
        if (typeof body.draft === "string") return { body: await voiceCall(() => voices.engines.qwen.keep({ id, name, draft: body.draft })) };
        if (typeof body.audio !== "string" || !body.audio) throw new HttpError(400, "Send a designed draft or a recording");
        const transcript = typeof body.transcript === "string" ? body.transcript.trim().slice(0, 1000) : "";
        return { body: await voiceCall(() => voices.engines.qwen.keep({ id, name, audio: body.audio, transcript })) };
    });
    router.delete("/api/voices/custom/:id", async req => ({ body: await voiceCall(() => voices.engines.qwen.forget(customVoiceId(req.params.id))) }));

    // ---------------------------------------------------------------- static files

    const publicRoot = resolve(options.publicDir);
    function serveStatic(path: string, res: import("node:http").ServerResponse): boolean {
        const file = resolve(publicRoot, "." + decodeURIComponent(path === "/" ? "/index.html" : path));
        if (file !== publicRoot && !file.startsWith(publicRoot + sep)) return false;
        if (!existsSync(file) || !statSync(file).isFile()) return false;
        res.writeHead(200, { "Content-Type": MIME[extname(file).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-cache" });
        res.end(readFileSync(file));
        return true;
    }

    const server = createServer(async (req, res) => {
        try {
            if (await router.handle(req, res)) return;
            const path = new URL(req.url ?? "/", "http://localhost").pathname;
            if (req.method === "GET" && !path.startsWith("/api/") && serveStatic(path, res)) return;
            sendJson(res, 404, { error: "Not found" });
        } catch (err) {
            if (!res.headersSent) sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
        }
    });

    return { server, sessions, records, registry, locations, personalities, voices };
}
