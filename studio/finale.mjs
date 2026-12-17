import { ff, read, cache } from "./capture.mjs";
import { chromium } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";
const dir = "exports/studio/duel/";
const intent = read(dir + "intent.json");
const game = read("data/games/" + intent.source + ".json");
const event = (n) => game.events.find((e) => e.seq === n && e.visibility.scope === "public");
assert.deepEqual(intent.players, ["Claude-1", "GPT-1"]);
assert.equal(event(211).data.voterId, "Claude-2");
assert.equal(event(211).data.choice, "GPT-1");
assert.match(event(217).text, /Claude-1: Werewolf/);
const cards = [
    [
        "BOT PARTY   /   ONE NIGHT WEREWOLF",
        "Two Seers, one liar",
        "Only one Seer card is in play. Find the wolf.",
        "EDITED GAMEPLAY   /   41F6CDE4",
        4,
        1,
    ],
    [
        "CLAUDE-2   /   VOTES FOR GPT-1",
        "“Two Seers, one liar.”",
        "“Covering the side nobody else is covering.”",
        "THE FINAL VOTE   /   211",
        4,
        211,
    ],
    [
        "TIED VOTE   /   BOTH ELIMINATED",
        "Claude-1   2  :  2   GPT-1",
        "Claude-1 and GPT-1 are voted out!",
        "THE COUNT   /   213–214",
        4,
        214,
    ],
    [
        "CARDS UP   /   THE VILLAGE WINS",
        "Claude-1 was the wolf.",
        "GPT-1 was the real Seer. Both went down.",
        "THE REVEAL   /   216–217, 223",
        5,
        223,
    ],
];
const browser = await chromium.launch({ channel: "chrome" });
try {
    const page = await browser.newPage({ viewport: { width: 800, height: 540 } });
    for (const [i, [tag, title, body, foot, seconds, eventId]] of cards.entries()) {
        const p = dir + "slate" + i;
        await page.setContent(
            "<style>body{background:radial-gradient(at 90% 10%,#443367,#0e0d20 70%);color:#fff6e4;font:25px Segoe UI;padding:64px}header,footer{font:bold 16px Consolas;color:#86edcd;letter-spacing:2px}footer{position:absolute;bottom:62px;color:#ceb4f8}h1{font:bold 46px Georgia;margin:100px 0 18px}</style><header>" +
                tag +
                "</header><h1>" +
                title +
                "</h1>" +
                body +
                "<footer>" +
                foot +
                "</footer>",
        );
        await page.screenshot({ path: p + ".png" });
        ff(
            "-loop",
            "1",
            "-framerate",
            "12",
            "-i",
            p + ".png",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=44100:cl=mono",
            "-t",
            String(seconds),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            p + ".mp4",
        );
    }
} finally {
    await browser.close();
}
export function join(files, name) {
    ff(
        ...files.flatMap((f) => ["-i", dir + f + ".mp4"]),
        "-filter_complex",
        files.map((_, i) => "[" + i + ":v][" + i + ":a]").join("") + "concat=n=" + files.length + ":v=1:a=1[v][a]",
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        dir + name + ".mp4",
    );
    ff("-xerror", "-i", dir + name + ".mp4", "-f", "null", "-");
}
join(["slate1", "slate2", "slate3"], "silent");
fs.writeFileSync(
    dir + "ending-plan.json",
    JSON.stringify(
        {
            cards,
            baseline: "silent",
            candidate: "recorded",
            hypothesis: "Cached vote and narration should relieve dead air without advancing the identity reveal.",
            pass: "Identical picture, fewer than 3 seconds of silence, intelligible, no truncated words. Keep text.",
            budget: "one 13-second pair, no new speech generation",
        },
        null,
        2,
    ),
);
