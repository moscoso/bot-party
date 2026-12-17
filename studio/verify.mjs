import assert from "node:assert/strict";
import { ff, read, replay } from "./capture.mjs";
import { decisions, cuts, validate } from "./story.mjs";
import fs from "node:fs";
const events = new Map(replay.events.map((e) => [e.seq, e]));
for (const row of cuts.raw) assert.equal(events.get(row.seq).visibility.scope, "public");
for (const d of decisions)
    for (const r of d.context) {
        const e = events.get(r.seq);
        assert(e.seq < d.seq);
        assert(e.visibility.scope === "public" || e.data.playerId === d.seat);
    }
validate(read("studio/pilot.json"));
for (const [id, pattern] of [
    [44, /swapped cards with GPT-1/],
    [67, /Villager/],
    [79, /swapped with Claude/],
    [97, /Insomniac/],
    [184, /Gemini/],
    [188, /Gemini: 3/],
    [191, /Robber.*Werewolf/],
    [192, /Villager/],
    [193, /Werewolf.*Robber/],
    [198, /village wins/],
])
    assert.match(events.get(id).text, pattern);
const tests = [];
for (const [seq, at] of [
    [84, 4.702],
    [124, 1.683],
]) {
    const [a, b] = ["balance", "gaze"].map((v) =>
        ff(
            "-i",
            "exports/studio/gaze/" + seq + "-" + v + ".mp4",
            "-vf",
            "crop=160:120:220:172,scale=80:60,format=gray",
            "-an",
            "-f",
            "rawvideo",
            "-",
        ),
    );
    assert.equal(a.length, b.length);
    const changes = [];
    for (let i = 0; i < a.length; i += 4800) {
        let delta = 0;
        for (let j = i; j < i + 4800; j++) delta += Math.abs(a[j] - b[j]);
        changes.push(delta / 4800);
    }
    const pre = Math.max(...changes.slice(0, Math.floor((at - 0.25) * 12)));
    const post = Math.max(...changes.slice(Math.ceil(at * 12)));
    tests.push({ seq, pre, post, firstChange: changes.findIndex((x) => x > 1) / 12 });
    assert(pre < 1 && post > 4, JSON.stringify(tests));
}
console.log("Verified public facts, seat boundaries and decoded face movement", tests);
fs.writeFileSync("exports/studio/gaze/checks.json", JSON.stringify(tests));
