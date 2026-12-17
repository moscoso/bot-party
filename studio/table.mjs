import { ff, read, cache } from "./capture.mjs";
import { join } from "./finale.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
const dir = "exports/studio/duel/";
const intent = read(dir + "intent.json");
const game = read("data/games/" + intent.source + ".json");
const cards = read(dir + "ending-plan.json").cards.slice(1);
const clips = cards.map((c, i) => {
    const e = game.events.find((e) => e.seq === c[5] && e.visibility.scope === "public");
    const a = cache.find((a) => e.text.endsWith(a.text) || e.data.reason === a.text);
    assert(a && a.durationMs < c[4] * 1000 && /^[a-f0-9]{24}$/.test(a.id));
    const output = "vote" + i;
    ff(
        "-i",
        dir + "slate" + (i + 1) + ".mp4",
        "-i",
        "data/voice/" + a.id + ".mp3",
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-c:v",
        "copy",
        "-af",
        "adelay=130,apad",
        "-t",
        String(c[4]),
        "-c:a",
        "aac",
        dir + output + ".mp4",
    );
    return { output, id: a.id, event: e.seq };
});
const endings = clips.map((c) => c.output);
join(endings, "recorded");
const parts = ["slate0", ...intent.ids.map((id) => id + "-balance"), ...endings];
join(parts, "table");
fs.writeFileSync(dir + "table.json", JSON.stringify({ parts, clips }, null, 2));
ff("-ss", "22", "-i", dir + "table.mp4", "-frames:v", "1", dir + "table.jpg");
