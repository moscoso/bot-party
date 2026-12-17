import fs from "node:fs";
import { chromium } from "playwright-core";
import { ff, render } from "./capture.mjs";
import { takes } from "./story.mjs";
const dir = "exports/studio/pilot";
const ids = [...takes, 113].sort((a, b) => a - b);
for (const id of ids) if (!fs.existsSync(dir + "/" + id + "-balance.mp4")) await render(id, "balance", dir);
const cards = [
    [
        "ONE NIGHT  /  01",
        "The counterfeit thief",
        "Cards can change hands while you sleep.<br>Find the wolf before the vote.",
        "EDITED GAMEPLAY   •   WEREWOLF   /   99A292C9",
        5,
    ],
    [
        "THE VOTE  /  184–189",
        "Gemini goes down.",
        "Three votes for Gemini. One for GPT-1.",
        "CARDS UP   /   WHO WAS THE ROBBER?",
        4,
    ],
    [
        "THE SWAP  /  191–194",
        "Gemini robbed GPT-1.",
        "Gemini &nbsp; Robber → Werewolf<br>GPT-1 &nbsp; Werewolf → Robber",
        "CLAUDE STAYED THE VILLAGER   •   GPT-2 WAS THE SEER",
        7,
    ],
    [
        "THE RESULT  /  198",
        "Right vote. Wrong story.",
        "GPT-1 bluffed about robbing Claude.<br>That vote helped win the game for the village.",
        "BOT PARTY   /   EDITORIAL RECAP",
        6,
    ],
];
const browser = await chromium.launch({ channel: "chrome" });
try {
    const page = await browser.newPage({ viewport: { width: 800, height: 540 } });
    for (const [i, [k, title, copy, foot, length]] of cards.entries()) {
        await page.setContent(
            "<style>body{background:radial-gradient(at 80% 0%,#423060,#100f20 72%);color:#faf4e8;padding:60px;font:26px/1.5 Segoe UI}b,small{font:bold 15px Consolas;letter-spacing:2px;color:#83efd2}h1{font: bold 46px Georgia;margin:74px 0 16px}small{position:absolute;bottom:55px;left:68px;color:#d9befd}</style><b>" +
                k +
                "</b><h1>" +
                title +
                "</h1>" +
                copy +
                "<small>" +
                foot +
                "</small>",
        );
        const p = dir + "/card" + i;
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
            String(length),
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
const parts = ["card0", ...ids.map((n) => n + "-balance"), "card1", "card2", "card3"];
fs.writeFileSync(
    dir + "/episode.json",
    JSON.stringify({ parts, cards, mode: "chronological excerpts with editorial cards, original cached voices" }),
);
ff(
    ...parts.flatMap((p) => ["-i", dir + "/" + p + ".mp4"]),
    "-filter_complex",
    parts.map((_, i) => "[" + i + ":v][" + i + ":a]").join("") + "concat=n=" + parts.length + ":v=1:a=1[v][a]",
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
    dir + "/thief.mp4",
);
ff("-xerror", "-i", dir + "/thief.mp4", "-f", "null", "-");
ff("-ss", "55", "-i", dir + "/thief.mp4", "-frames:v", "1", dir + "/still.jpg");
