import fs from "node:fs";
import { read, line, render } from "./capture.mjs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

export function discover(game) {
    if (game.gameType !== "onuw" || game.seats.some((s) => s.provider === "demo")) return;
    const audience = game.events.filter((e) => e.visibility.scope === "public" && e.text);
    const tally = audience.find((e) => e.type === "vote.tallied");
    if (!tally || tally.data.margin !== 0) return;
    const players = Object.keys(tally.data.counts).filter(
        (k) => tally.data.counts[k] === Math.max(...Object.values(tally.data.counts)),
    );
    if (players.length !== 2) return;
    const turns = audience.filter((e) => ["player.spoke", "player.reacted"].includes(e.type));
    const speeches = turns.filter((e) => e.type === "player.spoke");
    const opposed = players.map((id) => speeches.find((e) => e.data.playerId === id && e.data.label === "claims Seer"));
    if (opposed.some((e) => !e)) return;
    const witnesses = game.seats.filter((s) => !players.includes(s.id));
    const opening = game.seats.map((s) => speeches.find((e) => e.data.playerId === s.id));
    const closing = witnesses.map((s) => speeches.findLast((e) => e.data.playerId === s.id));
    const debate = turns.findIndex(
        (e, i) =>
            i > 0 &&
            players.includes(e.data.playerId) &&
            players.includes(e.data.to) &&
            e.data.to === turns[i - 1].data.playerId &&
            turns[i - 1].type === "player.spoke",
    );
    if (debate < 1 || [...opening, ...closing].some((e) => !e)) return;
    const reaction = turns.findLast(
        (e) => e.type === "player.reacted" && closing.some((c) => c.data.playerId === e.data.to && c.seq < e.seq),
    );
    const beats = [...opening, ...opposed, turns[debate - 1], turns[debate], ...closing, reaction].filter(Boolean);
    const selected = turns.filter((e) => beats.includes(e));
    if (
        !selected.every((e) => {
            try {
                return line(e.seq, game).duration > 0;
            } catch {
                return false;
            }
        })
    )
        return;
    const ids = selected.map((e) => e.seq);
    const before = turns[debate - 1].seq,
        reply = turns[debate].seq;
    const endings = audience
        .filter((e) => ["vote.tallied", "player.revealed", "game.ended"].includes(e.type))
        .map((e) => ({ seq: e.seq, text: e.text }));
    return {
        source: game.id,
        players,
        ids,
        omitted: turns.filter((e) => !ids.includes(e.seq)).map((e) => e.seq),
        before,
        reply,
        endings,
        seconds: selected.reduce((n, e) => n + line(e.seq, game).duration / 1000, 0),
        risk: "Opener and closer may depend on discarded exchanges. Keep the challenge before its reaction.",
        mode: "Authentic chronological excerpts, editorial intro and public results",
        seed: 252494822,
    };
}
const root = "exports/studio/duel";
fs.mkdirSync(root, { recursive: true });
const games = fs
    .readdirSync("data/games")
    .filter((f) => /^[a-f0-9-]{36}\.json$/.test(f))
    .map((f) => read("data/games/" + f));
const match = games
    .map(discover)
    .filter(Boolean)
    .sort((a, b) => a.seconds - b.seconds)[0];
assert(match && match.seconds < 145);
const game = games.find((g) => g.id === match.source);
const turns = game.events
    .filter((e) => e.visibility.scope === "public" && ["player.spoke", "player.reacted"].includes(e.type))
    .map(({ seq, text }) => ({ seq, text }));
const restored = turns.filter((e) => match.ids.includes(e.seq));
const table = restored.filter((e) => e.seq !== match.before);
const payload = { raw: turns, table, restored };
const hash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
if (fs.existsSync(root + "/intent.json")) assert.equal(read(root + "/intent.json").hash, hash);
else
    fs.writeFileSync(
        root + "/intent.json",
        JSON.stringify(
            {
                ...match,
                hash,
                started: new Date(),
                budget: "one local render per included line, $0",
                hypothesis: "Preserve the setup before a short challenge to keep opposing accounts intelligible.",
                pass: "Anchor every reaction, retain both Seers and tie, compare against a missing setup in both orders.",
            },
            null,
            2,
        ),
    );
fs.writeFileSync(root + "/audience.json", JSON.stringify(payload, null, 2));
console.log(match);
if (process.argv.includes("--render")) {
    const lock = "exports/studio/worker.lock";
    fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
    try {
        for (const seq of match.ids) {
            if (fs.existsSync(root + "/" + seq + "-balance.ok")) continue;
            const result = await render(seq, "balance", root, game);
            fs.writeFileSync(root + "/" + seq + "-balance.ok", JSON.stringify(result));
            console.log(result);
        }
    } finally {
        fs.unlinkSync(lock);
    }
}
