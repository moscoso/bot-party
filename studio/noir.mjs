import { read, ff, line, cache } from "./capture.mjs";
import fs from "node:fs";
import { encode } from "./encode.mjs";

import assert from "node:assert/strict";

import { draw } from "./woodcut.mjs";

const root = "exports/studio/duel/";
const source = read("data/games/" + read(root + "intent.json").source + ".json");
const version = process.argv[2] || "promise";
assert(/^[a-z-]+$/.test(version));
const path = root + version;
const linear = ["pact", "reckoning", "verdict"].includes(version);
const story = read("studio/" + (linear ? "fourth" : version) + ".json");
if (linear) {
    story.linear = true;
    story.interactive = false;
    story.mode = "Edited public speech. Simultaneous votes shown in two groups for dramatic effect. Opening line repeated.";
    story.hypothesis = "Carry the pact directly into the vote and make the cost of breaking it explicit.";
    story.shots.find(([shot]) => shot === "ballots")[3] = 2100;
    const ballots = source.events.filter(e => e.visibility.scope === "public" && e.type === "vote.cast");
    assert.deepEqual(ballots.map(e => [e.data.voterId, e.data.choice]), [
        ["GPT-1","Claude-1"],["Claude-1","GPT-1"],["Claude-2","GPT-1"],["GPT-2","Claude-1"]
    ]);
}
if (version === "reckoning" || version === "verdict") {
    const script = read("studio/" + version + ".json");
    const [take] = read("exports/studio/" + version + "/takes.json").takes;
    assert(take.text === script.lines[0][1] && /^[a-f0-9]{16}\.wav$/.test(take.file));
    const roles = script.references.slice(2).map(seq =>
        source.events.find(e => e.seq === seq && e.visibility.scope === "public")?.text);
    assert(roles[0].includes("GPT-1: Seer") && roles[1].includes("Claude-1: Werewolf"));
    story.commentary = { ...take, references: script.references };
    story.mode += " Original editorial voiceover during the price card.";
    const price = story.shots.find(([shot]) => shot === "price");
    price[3] = Math.max(price[3], Math.ceil((take.duration + 0.45) * 1000));
    price[5] = take.text;
}
const cast = ["GPT-1", "Claude-1", "Claude-2", "GPT-2"];
let clock = 0;
const timeline = story.shots.map(([shot, seq, start, end, pause, caption]) => {
    const t = clock;
    clock += (end - start + pause) / 1000;
    if (!seq) return { shot, t, caption };
    const event = source.events.find((e) => e.seq === seq && e.visibility.scope === "public");
    assert(event);
    const a =
        seq < 191 ? line(seq, source) : cache.find((x) => x.text === event.data.reason || event.text.endsWith(x.text));
    assert(a && /^[a-f0-9]{24}$/.test(a.id));
    const duration = a.duration ?? a.durationMs;
    assert(start >= 0 && end <= duration + 5 && start < end, "time " + seq);
    return {
        shot,
        t,
        seq,
        start,
        end,
        caption,
        id: a.id,
        speaker: event.data.playerId || event.data.voterId || "Narrator",
    };
});
const fps = 18,
    total = Math.ceil(clock * fps);
const intent = {
    ...story,
    source: source.id,
    timeline,
    clock,
    fps,
    cast,
    omissions: source.events
        .filter((e) => e.visibility.scope === "public" && e.text && !timeline.some((s) => s.seq === e.seq))
        .map((e) => e.seq),
};
fs.writeFileSync(path + ".json", JSON.stringify(intent, null, 2));
// Original score. Bowed fifths under the interrogation, watch ticks and struck metal on each count.
const rate = 44100,
    N = Math.ceil(rate * clock);
const mix = new Float32Array(N);
const sine = (x) => Math.sin(2 * Math.PI * x);
let seed = 19;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
const climax = timeline.find((x) => x.shot === "ballots").t;
const hit = timeline.find((x) => x.shot === "tie").t;
for (let i = 0; i < N; i++) {
    const t = i / rate;
    const envelope = Math.min(1, t * 2, (clock - t) * 1.4);
    const drone =
        sine(55 * t + 0.04 * sine(t * 0.2)) + 0.48 * sine(82.4 * t) + 0.29 * sine(110.22 * t) + 0.25 * sine(164.9 * t);
    mix[i] =
        envelope * (drone * (0.024 + 0.009 * sine(0.24 * t)) + 0.003 * rand()) * (t > climax && t < hit ? 0.14 : 1);
}
function strike(at, f, amp, decay, metal = 0) {
    for (let j = 0; j < rate * decay * 6 && Math.round(at * rate) + j < N; j++) {
        const t = j / rate;
        mix[Math.round(at * rate) + j] +=
            amp *
            Math.exp(-t / decay) *
            Math.min(1, t * 500) *
            (sine(t * f) +
                0.37 * sine(t * f * 2.01) +
                metal * (0.33 * sine(t * f * 4.43) + rand() * Math.exp(-t * 65)));
    }
}
for (let t = 0.18; t < climax; t += t < climax - 8 ? 0.73 : 0.47) {
    strike(t, 71, 0.07, 0.095);
    strike(t + 0.17, 810, 0.028, 0.021, 1);
}
for (const beat of timeline) {
    if (!beat.seq || beat.shot === "title") strike(beat.t, beat.shot === "title" ? 196 : 110, 0.055, 0.7, 1);
    if (beat.shot === "price" && story.commentary) {
        const pcm = ff("-i", "exports/studio/" + version + "/" + story.commentary.file, "-ac", "1", "-ar", String(rate), "-f", "f32le", "-");
        const voice = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
        const gain = Math.min(2, 0.125 / Math.sqrt(voice.reduce((sum, x) => sum + x * x, 0) / voice.length));
        const offset = Math.round((beat.t + 0.15) * rate);
        voice.forEach((value, i) => mix[offset + i] += gain * value);
    }
    if (!beat.seq) continue;
    const pcm = ff(
        "-i",
        "data/voice/" + beat.id + ".mp3",
        "-ss",
        String(beat.start / 1000),
        "-t",
        String((beat.end - beat.start) / 1000),
        "-ac",
        "1",
        "-ar",
        String(rate),
        "-f",
        "f32le",
        "-",
    );
    const a = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
    const rms = Math.sqrt(a.reduce((sum, x) => sum + x * x, 0) / a.length);
    const gain = Math.min(2, 0.125 / rms);
    for (let j = 0; j < a.length; j++)
        mix[Math.round(beat.t * rate) + j] += a[j] * gain * Math.min(1, j / 220, (a.length - j) / 340);
}
for (const t of [0, 0.6, 1.2]) strike(climax + t, 132, 0.12, 0.1, 1);
strike(hit, 55, 0.24, 0.55, 1);
strike(hit + 0.03, 392, 0.072, 1.5, 1);
for (let i = 0; i < N; i++) mix[i] = Math.tanh(mix[i] * 1.23) * Math.min(1, (N - i) / 18000);
fs.writeFileSync(path + ".f32", Buffer.from(mix.buffer));
await encode(path, intent, draw, root);
