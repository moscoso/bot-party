import { read, ff, line, cache } from "./capture.mjs";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
export async function encode(path, intent, draw, root) {
    const rate = 44100,
        { clock, fps } = intent,
        total = Math.ceil(clock * fps);
    const browser = await chromium.launch({ channel: "chrome" });
    const encoder = spawn(
        "node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe",
        [
            "-loglevel",
            "error",
            "-y",
            "-f",
            "image2pipe",
            "-framerate",
            String(fps),
            "-c:v",
            "mjpeg",
            "-i",
            "-",
            "-f",
            "f32le",
            "-ar",
            String(rate),
            "-ac",
            "1",
            "-i",
            path + ".f32",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-preset",
            "veryfast",
            "-crf",
            "16",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            "-movflags",
            "+faststart",
            path + ".mp4",
        ],
        { stdio: ["pipe", "inherit", "inherit"] },
    );
    const closed = once(encoder, "close");
    try {
        const page = await browser.newPage();
        if (root)
            await page.setContent(
                '<canvas width="960" height="540"></canvas>' +
                (intent.toySet ? ["cast.png","tie.png","win.png"] : ["cast.png"]).map(file =>
                    '<img src="data:image/png;base64,' + fs.readFileSync(root + file).toString("base64") + '">'
                ).join(""),
            );
        else await page.setContent(`<canvas width="${Number(intent.width || 960)}" height="${Number(intent.height || 540)}"></canvas>`);
        if (root) await page.evaluate(async () => Promise.all(Array.from(document.images, img => img.decode())));
        await page.addScriptTag({ content: "window.draw=" + draw.toString() });
        await page.evaluate((data) => (window.data = data), intent);
        for (let f = 0; f < total; f += 9) {
            if (fs.existsSync("exports/studio/STOP")) throw Error("Cancelled");
            const frames = await page.evaluate(
                ([first, last]) => {
                    const out = [];
                    for (let i = first; i < last; i++) out.push(window.draw(i, window.data));
                    return out;
                },
                [f, Math.min(total, f + 9)],
            );
            for (const frame of frames)
                if (!encoder.stdin.write(Buffer.from(frame, "base64"))) await once(encoder.stdin, "drain");
        }
    } finally {
        encoder.stdin.end();
        await browser.close();
    }
    assert.equal((await closed)[0], 0);
    ff("-xerror", "-i", path + ".mp4", "-f", "null", "-");
    ff("-ss", "1", "-i", path + ".mp4", "-frames:v", "1", path + ".jpg");
    fs.unlinkSync(path + ".f32");
    console.log(path, clock);
}
