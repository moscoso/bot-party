import fs from "node:fs";
import { randomInt } from "node:crypto";
import { ff, read } from "./capture.mjs";
import { validate } from "./story.mjs";
const root = "exports/studio/";
const id = process.argv[2] || new Date().toLocaleDateString("sv-SE");
if (!/^(pilot|gaze|\d{4}-\d\d-\d\d)$/.test(id)) throw Error("Bad run");
const dir = root + id + "/";
if (!fs.existsSync(dir + "report.json")) throw Error("Production incomplete");
if (process.argv.includes("--validate")) {
    validate(read(dir + "review.json"));
    console.log("References and scale validated");
} else {
    const dest = dir + "blind/";
    if (!fs.existsSync(dest + "manifest.json")) {
        fs.mkdirSync(dest, { recursive: true });
        const keys = [],
            manifest = [];
        for (const [index, p] of read(dir + "report.json").pairs.entries()) {
            const src = dir + p.name + ".mp4";
            const first = randomInt(2);
            for (const [j, swap] of [first, 1 - first].entries()) {
                const name = "screen-" + (index + 1) + "-" + (j + 1) + ".mp4";
                if (swap)
                    ff(
                        "-i",
                        src,
                        "-vf",
                        "crop=iw:ih,split[a][b];[a]crop=800:540:800:0[l];[b]crop=800:540:0:0[r];[l][r]hstack",
                        "-c:a",
                        "copy",
                        "-crf",
                        "16",
                        dest + name,
                    );
                else ff("-i", src, "-c:a", "copy", "-crf", "16", dest + name);
                manifest.push({ name, event: p.seq });
                keys.push({ name, A: swap ? p.right : p.left, B: swap ? p.left : p.right });
            }
        }
        fs.writeFileSync(dir + "key.json", JSON.stringify(keys));
        fs.writeFileSync(dest + "manifest.json", JSON.stringify(manifest));
    }
    console.log(dest, read(dest + "manifest.json"));
}
