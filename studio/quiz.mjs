import fs from "node:fs";
import assert from "node:assert/strict";
import { read, line, ff } from "./capture.mjs";
import { encode } from "./encode.mjs";
import { draw } from "./quiz-art.mjs";
import { createHash } from "node:crypto";
const root = "exports/studio/";
export function discover() {
    const games = fs
        .readdirSync("data/games")
        .filter((f) => /^[0-9a-f-]{36}\.json$/.test(f))
        .map((f) => read("data/games/" + f));
    const stories = [];
    for (const game of games.filter((g) => g.gameType === "codenames" && !g.seats.some((s) => s.provider === "demo"))) {
        const events = game.events.filter((e) => e.visibility.scope === "public");
        let round;
        const rounds = [];
        for (const e of events) {
            if (e.type === "player.spoke" && e.data.label === "gives the clue") {
                round = { clue: e.data.text.split(" - ")[0], seq: e.seq, guesses: [] };
                rounds.push(round);
            }
            if (e.type === "player.spoke" && e.data.label?.startsWith("suggests ")) round.guesses.push({ seq: e.seq });
            if (e.type === "codenames.reveal") Object.assign(round.guesses.at(-1), { result: e.seq, ...e.data });
        }
        for (const team of ["blue", "red"]) {
            const fails = rounds.filter(
                (r) =>
                    r.guesses.length >= 2 &&
                    r.guesses.at(-1).team === team &&
                    r.guesses.at(-1).outcome === "neutral" &&
                    r.guesses.slice(0, -1).every((g) => g.outcome === "correct"),
            );
            if (fails.length < 2) continue;
            const hook = events.find(
                (e) => e.type === "player.reacted" && e.seq > fails[0].seq && e.seq < fails[0].guesses[0].seq,
            );
            const final = rounds.at(-1);
            if (
                final.seq <= fails.at(-1).seq ||
                final.guesses.length !== 1 ||
                final.guesses[0].outcome !== "correct" ||
                final.guesses[0].remaining[final.guesses[0].team] !== 0
            )
                continue;
            const chosen = [...fails.slice(-3), final];
            if (chosen.map((x) => x.clue).join() !== "BEAR,LOG,POND,RAINBOW") continue; // illustrations and editorial decoys for this episode
            const all = chosen.flatMap((r) => [r.seq, ...r.guesses.map((g) => g.seq)]);
            if (hook) all.push(hook.seq);
            const duration = all.reduce((n, i) => n + line(i, game).duration, 0);
            stories.push({ game, events, chosen, hook, duration });
        }
    }
    return stories.sort((a, b) => a.duration - b.duration)[0];
}
export async function produce(version) {
    const { game, events, chosen, hook } = discover();
    const ask = version !== "recap",
        fast = version === "sprint";
    const decoys = {
        BEAR: ["CAVE", "RABBIT", "SALMON"],
        LOG: ["NOTE", "FIRE", "WOOD"],
        POND: ["LILY", "DUCK", "ROUND"],
    };
    const timeline = [];
    let clock = 0;
    function shot(kind, ms, meta = {}, seq) {
        const a = seq ? line(seq, game) : null;
        const duration = ms + (a?.duration || 0);
        timeline.push({
            kind,
            t: clock / 1000,
            duration,
            seq,
            id: a?.id,
            speaker: a?.playerId,
            caption: a?.text,
            ...meta,
        });
        clock += duration;
    }
    shot("intro", 2200, { title: ask ? "READ HIS MIND" : "ONE MORE GUESS" });
    for (const [i, r] of chosen.entries()) {
        const meta = { round: i + 1, clue: r.clue, count: r.guesses.length, team: r.guesses[0].team };
        if (i === 2)
            shot("stakes", 2300, {
                ...meta,
                title: "BLUE NEEDS THREE",
                subtitle: "Red only needs one. Blue has to sweep.",
            });
        shot("clue", 500, meta, r.seq);
        if (!i && hook && !fast) shot("heckle", 160, meta, hook.seq);
        const hits = [];
        for (const [j, g] of r.guesses.entries()) {
            const q = {
                ...meta,
                answer: g.word,
                correct: g.outcome === "correct",
                result: g.result,
                hits: [...hits],
                index: j,
            };
            if (!q.correct && ask) {
                assert(decoys[r.clue].includes(q.answer));
                shot("predict", fast ? 2100 : 3200, { ...q, choices: decoys[r.clue] });
            }
            shot("guess", 180, q, g.seq);
            shot("reveal", q.correct ? 920 : 1760, q);
            hits.push(q.answer);
        }
    }
    assert(events.find((e) => e.type === "game.ended").data.winningTeams.includes("red"));
    shot("outro", 2900, { title: "RED WINS", subtitle: "Blue was one word away." });
    const path = root + "quiz/" + version;
    fs.mkdirSync(root + "quiz", { recursive: true });
    const intent = {
        version,
        fast,
        clock: clock / 1000,
        fps: 18,
        source: game.id,
        mode: "Selected recorded gameplay. Editorial questions and invented answer options, outside the game.",
        timeline,
        omitted: events
            .filter((e) => e.text && !timeline.some((x) => x.seq === e.seq || x.result === e.seq))
            .map((e) => e.seq),
        seed: game.seed,
    };
    fs.writeFileSync(path + ".json", JSON.stringify(intent, null, 2));
    const rate = 44100,
        audio = new Float32Array(Math.ceil((clock * rate) / 1000));
    function note(t, f, d, v, slide = 0) {
        const offset = Math.round(t * rate);
        for (let j = 0; j < rate * d && offset + j < audio.length; j++) {
            const x = j / rate,
                phase = Math.PI * 2 * (f * x + (slide * x * x) / 2);
            audio[offset + j] +=
                v * Math.min(1, x * 500) * (1 - x / d) ** 2 * (Math.sin(phase) + 0.22 * Math.sin(phase * 2));
        }
    }
    for (let t = 0, j = 0; t < intent.clock; t += 0.24, j++) {
        const shot = timeline.findLast((s) => s.t <= t);
        if (shot.kind === "predict" || shot.kind === "reveal") continue;
        if (j % 2 === 0) note(t, [98, 146.83, 110, 130.81][(j / 2) % 4], 0.26, 0.055, -28);
        else for (const h of [392, 493.88, 587.33]) note(t, h, 0.095, 0.012);
    }
    for (const s of timeline) {
        if (s.kind === "predict") for (let j = 0; j < 3; j++) note(s.t + j * 0.85, 630 + 100 * j, 0.21, 0.09);
        if (s.kind === "reveal") {
            if (s.correct) {
                note(s.t, 660, 0.24, 0.12);
                note(s.t + 0.1, 988, 0.42, 0.105);
            } else {
                note(s.t, 270, 0.65, 0.145, -220);
                note(s.t + 0.34, 185, 0.84, 0.125, -124);
            }
        }
        if (["intro", "outro"].includes(s.kind))
            for (const [i, f] of [392, 494, 587, 784].entries()) note(s.t + 0.13 * i, f, 0.56, 0.102);
        if (!s.id) continue;
        const data = ff("-i", "data/voice/" + s.id + ".mp3", "-ar", "44100", "-ac", "1", "-f", "f32le", "-");
        const pcm = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
        s.audioHash = createHash("sha256").update(data).digest("hex");
        const gain = Math.min(2, 0.125 / Math.sqrt(pcm.reduce((sum, x) => sum + x * x, 0) / pcm.length));
        for (let j = 0; j < pcm.length; j++) audio[Math.round(s.t * rate) + j] += pcm[j] * gain;
    }
    fs.writeFileSync(path + ".json", JSON.stringify(intent, null, 2));
    fs.writeFileSync(path + ".f32", Buffer.from(audio.map((x) => Math.tanh(1.28 * x)).buffer));
    await encode(path, intent, draw);
}
