import { ff } from "./capture.mjs";
import { createHash } from "node:crypto";
// Only decoded picture and sound enter these checks. No access to the A/B key.
export function screen(file) {
    const pcm = ff("-i", file, "-vn", "-ar", "16000", "-ac", "1", "-f", "s16le", "-");
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    let peak = 0,
        clipped = 0;
    for (const x of samples) {
        peak = Math.max(peak, Math.abs(x));
        if (Math.abs(x) >= 32767) clipped++;
    }
    const levels = {
        id: "peak-1",
        peak,
        clipped,
        pass: peak > 100 && clipped === 0,
        limits: "No judgment of acting or loudness comfort",
    };
    const sides = [0, 800].map((x) => {
        const data = ff("-i", file, "-an", "-vf", "crop=800:128:" + x + ":410,format=gray", "-f", "rawvideo", "-");
        const heights = [],
            orphans = [],
            hash = createHash("sha256");
        for (let t = 0; t < data.length; t += 800 * 128) {
            const rows = [];
            for (let y = 0; y < 128; y++) {
                const strip = data.subarray(t + y * 800, t + (y + 1) * 800);
                const left = strip.findIndex((p) => p > 66),
                    right = strip.findLastIndex((p) => p > 66);
                if (left < 0) continue;
                if (!rows.length || y - rows.at(-1).end > 5) rows.push({ begin: y, end: y, left, right });
                const r = rows.at(-1);
                r.end = y;
                r.left = Math.min(r.left, left);
                r.right = Math.max(r.right, right);
            }
            const ink = rows.filter((r) => r.end - r.begin >= 6);
            if (ink.length) heights.push(Math.max(...ink.map((r) => r.end - r.begin)));
            if (ink.length > 1 && ink.at(-1).right - ink.at(-1).left < 125) orphans.push(t / (800 * 128 * 12));
            hash.update(JSON.stringify(ink));
        }
        return {
            medianInkHeight: heights.sort((a, b) => a - b)[Math.floor(heights.length / 2)] ?? 0,
            narrowEndFrames: orphans.length,
            first: orphans[0],
            signature: hash.digest("hex"),
        };
    });
    return {
        levels,
        layout: {
            id: "wrap-1",
            sides,
            limits: "Luma threshold 66, final row under 125px. Estimates isolated words, cannot assess semantics.",
        },
    };
}
