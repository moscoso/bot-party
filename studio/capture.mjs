import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import path from "node:path";
export const read = (f) => JSON.parse(fs.readFileSync(f));
export const replay = read("exports/onuw-99a292c9-3a24-4520-8f8d-a72661a726e6/replay.json");
export const cache = fs
    .readdirSync("data/voice")
    .filter((x) => x.endsWith(".json"))
    .map((x) => read("data/voice/" + x));
export function line(seq, source = replay) {
    const e = source.events.find(
        (x) => x.seq === seq && x.visibility.scope === "public" && ["player.spoke", "player.reacted"].includes(x.type),
    );
    if (!e) throw Error("Invalid public line");
    const a = cache.find((x) => x.text === e.data.text);
    if (!a || !/^[a-f0-9]{24}$/.test(a.id)) throw Error("Missing cached voice " + seq);
    return { ...e.data, seq, words: a.words, duration: a.durationMs, id: a.id };
}
export function ff(...args) {
    return execFileSync(
        "node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe",
        ["-hide_banner", "-loglevel", "error", "-y", ...args],
        { timeout: 60000, maxBuffer: 48 * 1024 * 1024 },
    );
}
export async function render(seq, variant, dir, source = replay) {
    const data = line(seq, source),
        fps = 12,
        frames = Math.ceil((data.duration * fps) / 1000);
    const dst = dir + "/" + seq + "-" + variant;
    fs.mkdirSync(dir, { recursive: true });
    const browser = await chromium.launch({
        channel: "chrome",
        headless: true,
        args: ["--disable-background-networking"],
    });
    try {
        const page = await browser.newPage({ viewport: { width: 800, height: 540 } });
        await page.route("**/*", (route) => {
            const p = new URL(route.request().url()).pathname;
            if (p === "/")
                return route.fulfill({
                    contentType: "text/html",
                    body: '<!doctype html><meta charset=utf-8><link rel=stylesheet href=/styles.css><link rel=stylesheet href=/app.css><style>body{margin:0;padding:0}*{transition:none!important}</style><main id="root"></main>',
                });
            if (/^\/(js\/[\w-]+\.js|app\.css|styles\.css)$/.test(p))
                return route.fulfill({ path: path.resolve("public" + p) });
            return route.abort();
        });
        await page.goto("http://studio.local/");
        await page.evaluate(
            async ({ data, seats, variant }) => {
                let seed = 252494822,
                    time = 0,
                    callbacks = [];
                Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
                performance.now = () => time;
                window.requestAnimationFrame = (f) => callbacks.push(f);
                const { Stage2D } = await import("/js/stage2d.js");
                const stage = new Stage2D(document.querySelector("#root"));
                stage.reset(seats);
                stage.focus(data.playerId, data.to);
                stage.line({ ...data, startedAt: 0 });
                const spans = stage.subtitles.spans;
                const groups = [];
                if (variant !== "base") {
                    if (spans.length !== data.words.length) throw Error("Timing mismatch");
                    stage.subtitle.style.cssText =
                        "font:600 26px/1.25 Segoe UI;text-align:center;min-height:125px;padding:18px";
                    if (["balance", "gaze"].includes(variant)) stage.subtitle.style.textWrap = "balance";
                    let start = 0;
                    for (let i = 0; i < spans.length; i++) {
                        if (
                            (i - start >= 2 && /[.!?]$/.test(data.words[i].text)) ||
                            i - start >= 7 ||
                            i === spans.length - 1
                        ) {
                            groups.push({ start, end: i, at: data.words[start].startMs });
                            start = i + 1;
                        }
                    }
                }
                const cue = data.words.findLast((w) =>
                    seats.some((s) => s.id !== data.playerId && s.name === w.text.replace(/[.,?!]+$/, "")),
                );
                let turned = false;
                window.draw = (t) => {
                    time = t;
                    if (variant === "gaze" && cue && !turned && t >= cue.startMs - 250) {
                        const target = stage.byName(cue.text.replace(/[.,?!]+$/, ""));
                        stage.focus(data.playerId, target.player.id);
                        turned = true;
                    }
                    callbacks.splice(0).forEach((f) => f(t));
                    if (groups.length) {
                        const g = groups.findLast((x) => x.at <= t) || groups[0];
                        spans.forEach((s, i) => (s.hidden = i < g.start || i > g.end));
                        if (stage.subtitle.getBoundingClientRect().bottom > 540) throw Error("Caption overflow");
                    }
                    for (const a of document.getAnimations()) {
                        a.pause();
                        a.currentTime = t;
                    }
                };
            },
            {
                data,
                seats: source.seats.map(({ id, name, model, kind, provider }) => ({ id, name, model, kind, provider })),
                variant,
            },
        );
        for (let i = 0; i < frames; i++) {
            if (fs.existsSync("exports/studio/STOP")) throw Error("Cancelled");
            await page.evaluate((t) => window.draw(t), (i * 1000) / fps);
            await page.screenshot({ path: dst + i + ".png" });
        }
    } finally {
        await browser.close();
    }
    ff(
        "-framerate",
        "12",
        "-i",
        dst + "%d.png",
        "-i",
        "data/voice/" + data.id + ".mp3",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "17",
        "-c:a",
        "aac",
        "-movflags",
        "+faststart",
        dst + ".mp4",
    );
    ff("-i", dst + ".mp4", "-vf", "fps=1,scale=360:-2,tile=3x3", "-frames:v", "1", dst + ".jpg");
    for (let i = 0; i < frames; i++) fs.unlinkSync(dst + i + ".png");
    return { seq, variant, frames, voice: data.id, duration: data.duration };
}
