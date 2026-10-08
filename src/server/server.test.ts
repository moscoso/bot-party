import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MockAIProvider, formatResponder } from "../__tests__/mocks/provider.mock";
import type { GameEvent } from "../engine";
import { App, createApp } from "./app";

let app: App;
let base: string;
let dataDir: string;

beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), "botparty-"));
    app = createApp({
        dataDir,
        publicDir: join(process.cwd(), "public"),
        createProvider: seat => new MockAIProvider(seat.id === "Designer"
            ? () => "Moon Base: Astronaut, Engineer, Botanist, Cook, Medic, Pilot, Geologist\nBeach: Lifeguard, A, B, C"
            : formatResponder()),
    });
    await new Promise<void>(resolve => app.server.listen(0, resolve));
    base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    app.server.closeAllConnections();
    await new Promise(resolve => app.server.close(resolve));
    rmSync(dataDir, { recursive: true, force: true });
});

async function api(path: string, init?: RequestInit & { json?: unknown }) {
    const res = await fetch(base + path, {
        ...init,
        headers: { "Content-Type": "application/json" },
        body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    });
    const text = await res.text();
    let body: any = text;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, body };
}

/** Read an SSE stream until the session ends; onEvent can react (e.g. submit decisions) */
async function stream(sessionId: string, viewer: string, onEvent: (e: GameEvent) => void | Promise<void> = () => {}): Promise<GameEvent[]> {
    const res = await fetch(`${base}/api/sessions/${sessionId}/stream?viewer=${encodeURIComponent(viewer)}`);
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const events: GameEvent[] = [];
    let buffer = "";
    for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let split;
        while ((split = buffer.indexOf("\n\n")) >= 0) {
            const chunk = buffer.slice(0, split);
            buffer = buffer.slice(split + 2);
            const data = chunk.split("\n").find(l => l.startsWith("data: "));
            if (!data) continue;
            const event = JSON.parse(data.slice(6)) as GameEvent;
            events.push(event);
            await onEvent(event);
            if (event.type === "session.ended") {
                await reader.cancel();
                return events;
            }
        }
    }
    return events;
}

const threeBots = [
    { kind: "ai", provider: "anthropic", personality: "comedic" },
    { kind: "ai", provider: "openai" },
    { kind: "ai", provider: "google", personality: "made-up" },
];

describe("HTTP API", () => {
    it("lists games with their setup fields and presets", async () => {
        const { body } = await api("/api/games");
        expect(body.map((g: any) => g.id)).toEqual(["spyfall", "onuw", "codenames", "secret-hitler"]);
        const onuw = body.find((g: any) => g.id === "onuw");
        expect(onuw.configFields.map((f: any) => f.key)).toContain("deck");
        expect(onuw.presets.length).toBeGreaterThan(0);
        expect((await api("/api/presets")).body.map((p: any) => p.id)).toContain("showdown");
    });

    it("rejects bad game setups with readable errors", async () => {
        expect((await api("/api/sessions", { method: "POST", json: { gameType: "chess", seats: threeBots } })).status).toBe(404);
        const tooFew = await api("/api/sessions", { method: "POST", json: { gameType: "onuw", seats: threeBots.slice(0, 2) } });
        expect(tooFew.status).toBe(400);
        expect(tooFew.body.error).toMatch(/3-10 players/);
        const badSeat = await api("/api/sessions", { method: "POST", json: { gameType: "onuw", seats: [{ kind: "ai", provider: "skynet" }, ...threeBots] } });
        expect(badSeat.body.error).toMatch(/Seat 1/);
    });

    it("runs a game, streams it per viewer, and saves a replay", async () => {
        const created = await api("/api/sessions", { method: "POST", json: { gameType: "onuw", seats: threeBots, config: { dayRounds: 1, reactionFrequency: "never" }, seed: 4 } });
        expect(created.status).toBe(201);
        const id = created.body.id;
        const [all, audience] = await Promise.all([stream(id, "omniscient"), stream(id, "audience")]);

        expect(all.some(e => e.type === "player.thought")).toBe(true);
        expect(audience.some(e => e.type === "player.thought" || e.type === "onuw.info" || e.type === "ai.exchange")).toBe(false);
        expect(audience.some(e => e.type === "game.ended")).toBe(true);
        // Unknown personality falls back to neutral
        expect(all.find(e => e.type === "session.started")!.data.players[2].personality).toBe("neutral");

        let info;
        for (let i = 0; i < 20 && !(info = (await api(`/api/sessions/${id}`)).body).recordId; i++) await new Promise(r => setTimeout(r, 20));
        expect(info.status).toBe("finished");
        const replay = await api(`/api/replays/${info.recordId}`);
        expect(replay.body.record.events.length).toBe(all.length);
        expect(replay.body.summary.drama).toBeGreaterThanOrEqual(0);
    });

    it("lets a web human play: decision forms arrive on their stream and answers go through the API", async () => {
        const created = await api("/api/sessions", {
            method: "POST",
            json: { gameType: "spyfall", seats: [{ kind: "human", name: "Chris" }, ...threeBots.slice(0, 2)], config: { rounds: 2, reactionFrequency: "never" } },
        });
        const id = created.body.id;
        let answered = 0;
        const events = await stream(id, "player:Chris", async e => {
            if (e.type !== "decision.requested" || e.data.playerId !== "Chris") return;
            expect(e.data.fields.length).toBeGreaterThan(0);
            const values = Object.fromEntries(e.data.fields.map((f: any) => [f.name, f.type === "choice" ? f.options[0].value : "Something clever"]));
            const bad = await api(`/api/sessions/${id}/decisions/${e.data.decisionId}`, { method: "POST", json: { values: { ...values, [e.data.fields[0].name]: "" } } });
            expect(bad.status).toBe(422);
            const ok = await api(`/api/sessions/${id}/decisions/${e.data.decisionId}`, { method: "POST", json: { values } });
            expect(ok.status).toBe(200);
            answered++;
        });
        expect(answered).toBeGreaterThan(0);
        expect(events.some(e => e.type === "player.thought")).toBe(false);
        expect(events.filter(e => e.type === "player.briefed").map(e => e.data.playerId)).toEqual(["Chris"]);
        expect(events.some(e => e.type === "game.ended")).toBe(true);
    });

    it("can stop a game that is waiting on a human", async () => {
        const created = await api("/api/sessions", { method: "POST", json: { gameType: "spyfall", seats: [{ kind: "human" }, ...threeBots.slice(0, 2)] } });
        const id = created.body.id;
        const events = await stream(id, "omniscient", async e => {
            if (e.type === "decision.requested" && e.data.playerId === "Human") await api(`/api/sessions/${id}/cancel`, { method: "POST" });
        });
        expect(events.at(-1)!.data.status).toBe("cancelled");
    });

    it("rates, tags, recaps and exports replays, and filters the library", async () => {
        const [replay] = (await api("/api/replays?game=onuw")).body;
        const rated = await api(`/api/replays/${replay.id}/meta`, { method: "POST", json: { rating: 1, favorite: true, tags: ["wild"] } });
        expect(rated.body).toMatchObject({ rating: 1, favorite: true, userTags: ["wild"] });
        expect((await api("/api/replays?favorite=true")).body.map((r: any) => r.id)).toEqual([replay.id]);
        expect((await api("/api/replays?q=wild")).body).toHaveLength(1);

        const recap = await api(`/api/replays/${replay.id}/recap`, { method: "POST", json: {} });
        expect(recap.body.headline).toBeTruthy();
        expect((await api(`/api/replays/${replay.id}`)).body.record.recap.headline).toBe(recap.body.headline);

        const transcript = await api(`/api/replays/${replay.id}/transcript?spoilers=false`);
        expect(transcript.body).toContain("# One Night Ultimate Werewolf");
    });

    it("serves stats", async () => {
        expect((await api("/api/stats/overview")).body.games).toBeGreaterThanOrEqual(2);
        const board = (await api("/api/stats/leaderboard?by=provider")).body;
        expect(board.map((r: any) => r.key)).toContain("anthropic");
        expect((await api("/api/stats/leaderboard?by=shoe-size")).status).toBe(400);
        expect((await api("/api/stats/balance?game=onuw")).body.games).toBeGreaterThanOrEqual(1);
    });

    it("manages custom locations, AI-drafted packs and personalities", async () => {
        const drafts = await api("/api/content/spyfall/locations/draft", { method: "POST", json: { theme: "space", count: 3 } });
        // "Beach" is a built-in and its roles are invalid, so only Moon Base survives
        expect(drafts.body.map((p: any) => p.location)).toEqual(["Moon Base"]);
        const saved = await api("/api/content/spyfall/locations", { method: "POST", json: drafts.body });
        expect(saved.body.custom.map((p: any) => p.location)).toEqual(["Moon Base"]);
        const spyfall = (await api("/api/games/spyfall")).body;
        expect(spyfall.configFields.find((f: any) => f.key === "location").options.map((o: any) => o.value)).toContain("Moon Base");
        expect((await api("/api/content/spyfall/locations/Moon%20Base", { method: "DELETE" })).body.custom).toEqual([]);

        const pirate = { id: "pirate", name: "Pirate", description: "Talks like a pirate", traits: { style: "Arr.", questioning: "Arr?", answering: "Aye.", suspicion: "Trust no swab.", decisions: "Bold." } };
        expect((await api("/api/personalities", { method: "POST", json: pirate })).status).toBe(201);
        expect((await api("/api/personalities")).body.map((p: any) => p.id)).toContain("pirate");
        expect((await api("/api/personalities", { method: "POST", json: { ...pirate, id: "neutral" } })).body.error).toMatch(/built-in/);
        expect((await api("/api/personalities/pirate", { method: "DELETE" })).status).toBe(200);
    });

    it("serves the web UI without letting paths escape the public folder", async () => {
        expect((await fetch(`${base}/`)).status).toBe(200);
        expect((await fetch(`${base}/..%2fpackage.json`)).status).toBe(404);
        expect((await fetch(`${base}/api/nope`)).status).toBe(404);
    });
});
