import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { render, line, read } from "./capture.mjs";
import { compare } from "./check.mjs";
import { screen } from "./critics.mjs";
import { decisions, cuts, metrics, highlights, validate } from "./story.mjs";
const root = "exports/studio",
    plan = read("studio/plan.json");
const today = new Date().toLocaleDateString("sv-SE");
import { choose } from "./planner.mjs";
const gaze = process.argv.includes("--gaze");
const pilot = process.argv.includes("--pilot"),
    smoke = process.argv.includes("--smoke");
if (!pilot && !smoke && !gaze && !process.argv.includes("--benchmark")) {
    const { drain } = await import("./loop.mjs");
    const { pending } = await import("../src/scripts/studio-queue.ts");
    if (process.argv.includes("--dry")) console.log(pending());
    else await drain();
    process.exit(0);
}
const id = gaze ? "gaze" : pilot ? "pilot" : smoke ? "scheduler-test" : today + "-" + Date.now();
const dir = root + "/" + id;
const feedback = fs.existsSync(root + "/feedback.jsonl")
    ? fs
          .readFileSync(root + "/feedback.jsonl", "utf8")
          .trim()
          .split(/\r?\n/)
          .filter(Boolean)
          .map(JSON.parse)
    : [];
const intent = dir + "/intent.json";
const cycles = fs.existsSync(intent)
    ? read(intent).cycles
    : gaze
      ? [plan.cycles.find((c) => c.id === "gaze")]
      : pilot
        ? plan.cycles.slice(0, 2)
        : smoke
          ? [{ ...plan.cycles[0], scenes: [84] }]
          : choose(plan, feedback, root);
const state = {
    id,
    started: new Date(),
    cwd: process.cwd(),
    revision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    node: process.version,
    seed: plan.seed,
    cycles,
    highlights,
    metrics,
    feedbackCount: feedback.length,
    costUSD: 0,
    pairs: [],
};
if (process.argv.includes("--dry")) {
    console.log({ id, cycles, cost: 0 });
    process.exit();
}
fs.mkdirSync(dir, { recursive: true });
const save = (file, obj) => {
    fs.writeFileSync(file + ".tmp", JSON.stringify(obj, null, 2));
    fs.renameSync(file + ".tmp", file);
};
if (fs.existsSync(dir + "/report.json")) {
    console.log("Already complete", id);
    process.exit();
}
const lock = root + "/worker.lock";
if (fs.existsSync(lock) && Date.now() - fs.statSync(lock).mtimeMs > 660000) fs.unlinkSync(lock);
fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
const timer = setTimeout(() => process.exit(124), 600000);
try {
    const checkpoint = dir + "/checkpoint.json";
    const done = fs.existsSync(checkpoint) ? read(checkpoint) : {};
    if (!fs.existsSync(intent)) save(intent, state);
    save(dir + "/audience.json", cuts);
    save(dir + "/private.json", decisions);
    if (pilot) save(dir + "/review.json", validate(read("studio/pilot.json")));
    for (const c of cycles) {
        if (!/^[a-z0-9-]+$/.test(c.candidate) || !/^[a-z0-9-]+$/.test(c.base) || c.scenes.length > 2)
            throw Error("Invalid plan");
        for (const seq of c.scenes) {
            const a = line(seq);
            if (a.duration > 30000) throw Error("Scene budget");
            for (const v of [c.base, c.candidate]) {
                const key = seq + "-" + v;
                if (!(fs.existsSync(dir + "/" + key + ".mp4") && (pilot || gaze || done[key] === a.id))) {
                    for (let attempt = 0; attempt < 2; attempt++) {
                        if (fs.existsSync(root + "/STOP")) throw Error("Cancelled");
                        try {
                            await render(seq, v, dir);
                            break;
                        } catch (e) {
                            if (attempt) throw e;
                        }
                    }
                }
                done[key] = a.id;
                save(checkpoint, done);
            }
            const pair = compare(dir, seq, c.base, c.candidate, randomInt(2));
            const file = dir + "/" + pair.name + ".mp4";
            save(file + ".json", screen(file));
            state.pairs.push(pair);
        }
    }
    state.finished = new Date();
    state.seconds = (state.finished - state.started) / 1000;
    state.status = !cycles.length
        ? "Queue exhausted • new experiment needed"
        : pilot || gaze
          ? "Exploratory • same-session review"
          : "Awaiting independent review";
    save(dir + "/report.json", state);
    console.log(id, state.status, state.seconds);
} catch (e) {
    save(dir + "/failure.json", { at: new Date(), error: String(e.message).split("\n")[0].slice(0, 200) });
    throw e;
} finally {
    clearTimeout(timer);
    fs.unlinkSync(lock);
}
