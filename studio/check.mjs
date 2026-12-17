import { line, ff } from "./capture.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
export function inspect(file, seq) {
    const a = line(seq);
    const sound = ff("-i", file, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-");
    const gray = ff("-i", file, "-an", "-vf", "crop=800:384:0:0,scale=80:40,format=gray", "-f", "rawvideo", "-");
    const frames = gray.length / 3200;
    assert.equal(frames, Math.ceil(a.duration * 0.012));
    assert(Math.abs(sound.length / 16 - a.duration) < 120 && sound.some((x) => x !== 0));
    const unique = new Set();
    for (let i = 0; i < gray.length; i += 3200) unique.add(gray.subarray(i, i + 3200).toString("base64"));
    assert(unique.size > frames / 3);
    return { gray, frames, unique: unique.size, pcm: createHash("sha256").update(sound).digest("hex") };
}
export function compare(dir, seq, base, candidate, flip) {
    const files = [base, candidate].map((x) => dir + "/" + seq + "-" + x + ".mp4");
    const [a, b] = files.map((x) => inspect(x, seq));
    assert.equal(a.pcm, b.pcm);
    let delta = 0;
    for (let i = 0; i < a.gray.length; i++) delta += Math.abs(a.gray[i] - b.gray[i]);
    const mean = delta / a.gray.length;
    assert(mean < 1, "Stage drift " + mean);
    if (flip) files.reverse();
    const name = seq + "-" + candidate + "-pair";
    ff(
        "-i",
        files[0],
        "-i",
        files[1],
        "-filter_complex",
        "[0:v][1:v]hstack=inputs=2[v]",
        "-map",
        "[v]",
        "-map",
        "0:a",
        "-c:a",
        "copy",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        dir + "/" + name + ".mp4",
    );
    ff("-xerror", "-i", dir + "/" + name + ".mp4", "-f", "null", "-");
    return {
        name,
        seq,
        frames: a.frames,
        moving: [a.unique, b.unique],
        mean,
        pcm: a.pcm,
        left: flip ? candidate : base,
        right: flip ? base : candidate,
    };
}
