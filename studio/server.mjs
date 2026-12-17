import { pending } from "./discovery.mjs";
import { researchDesk } from "../src/scripts/studio-desk.ts";
import http from "node:http";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const test = process.argv.includes("--test");
const root = test ? process.env.STUDIO_TEST_ROOT : "exports/studio",
    host = test ? "127.0.0.1:4188" : "127.0.0.1:4187";
fs.mkdirSync(root, { recursive: true });
const read = (p) => JSON.parse(fs.readFileSync(p));
const feedback = root + "/feedback.jsonl";
const server = http.createServer(async (req, res) => {
    try {
        if (req.headers.host !== host) throw Error();
        const p = req.url;
        if (
            req.method === "POST" &&
            p === "/feedback" &&
            req.headers.origin === "http://" + host &&
            req.headers["content-type"] === "application/json"
        ) {
            let body = "";
            for await (const chunk of req) {
                body += chunk;
                if (body.length > 5000) throw Error();
            }
            const { kind, note, choice, again, run, pair } = JSON.parse(body);
            if (
                !["Preference", "Instruction", "Experiment", "Observation"].includes(kind) ||
                !["A", "B", "Neither", "Skip"].includes(choice) ||
                typeof note !== "string" ||
                typeof again !== "boolean" ||
                typeof run !== "string" ||
                typeof pair !== "string"
            )
                throw Error();
            fs.appendFileSync(
                feedback,
                JSON.stringify({ at: new Date(), kind, note, choice, again, run, pair }) + "\n",
            );
            return res.end("Saved");
        }
        if (req.method !== "GET") throw Error();
        if (p === "/data") {
            const runs = [];
            for (const d of fs
                .readdirSync(root)
                .filter((x) => /^(pilot|gaze|duel|quiz|support|casebook|coaster|match|dissent|archive|\d{4}-\d\d-\d\d(?:-\d{13})?)$/.test(x))) {
                const get = (n) =>
                    fs.existsSync(root + "/" + d + "/" + n + ".json") ? read(root + "/" + d + "/" + n + ".json") : null;
                const report = get("report");
                for (const pair of report?.pairs || []) {
                    if (/^[a-z0-9-]+$/.test(pair.name)) pair.check = get(pair.name + ".mp4");
                }
                const failure = get("failure");
                if (report || failure) runs.push({ id: d, report, failure, review: get("review"), cuts: get("audience") });
            }
            res.setHeader("Content-Type", "application/json");
            const cycles = cycleReports();
            return res.end(
                JSON.stringify({
                    runs,
                    cycles,
                    desk: studioBrief(cycles),
                    findings: read("studio/findings.json"),
                    notes: fs.existsSync(feedback)
                        ? fs.readFileSync(feedback, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse)
                        : [],
                }),
            );
        }
        if (p === "/") {
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            return res.end(
                fs
                    .readFileSync("studio/index.html", "utf8")
                    .replace('<main id="shows"></main>', () => fs.readFileSync("studio/player.html", "utf8")),
            );
        }
        if (!/^\/(pilot|gaze|duel|quiz|support|casebook|coaster|match|dissent|archive|\d{4}-\d\d-\d\d(?:-\d{13})?)\/[a-z0-9-]+\.(mp4|jpg)$/.test(p))
            throw Error();
        const size = fs.statSync(root + p).size;
        const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
        const start = range ? +range[1] : 0,
            end = range?.[2] ? Math.min(size - 1, +range[2]) : size - 1;
        if (start > end) throw Error();
        if (range) {
            res.statusCode = 206;
            res.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + size);
        }
        res.setHeader("Content-Length", end - start + 1);
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Type", p.endsWith("jpg") ? "image/jpeg" : "video/mp4");
        fs.createReadStream(root + p, { start, end }).pipe(res);
    } catch {
        res.writeHead(400).end();
    }
});

function cycleReports() {
    const directory = root + "/cycles/";
    if (!fs.existsSync(directory)) return [];
    const reports = [];
    for (const id of fs.readdirSync(directory)) {
        if (!/^[a-z0-9-]+$/.test(id)) continue;
        for (const filename of ["report", "failed", "intent"]) {
            const file = directory + id + "/" + filename + ".json";
            if (!fs.existsSync(file)) continue;
            const trial = { ...read(file), stage: filename };
            if (filename === "report" && /^dissent\/dissent-[a-f0-9]{8}(-(inside|reference|spread))?$/.test(trial.asset)) {
                const edit = read(root + "/" + trial.asset + ".json");
                trial.interview = {
                    election: edit.script.election,
                    decision: edit.decision,
                    tally: edit.tally,
                    inside: edit.inside,
                    reference: !!edit.reference,
                    condensed: !!edit.condensed,
                };
                trial.choices = 1;
            }
            const measurement = directory + id + "/comparison.json";
            if (filename === "report" && id.endsWith("-sync") && fs.existsSync(measurement)) {
                const pair = read(measurement);
                if (pair.matchedAudioAndCues && [pair.quietOpen, pair.loudOpen].every(values =>
                    Array.isArray(values) && values.length === 2 && values.every(Number.isFinite))) {
                    trial.movement = { quiet: pair.quietOpen, loud: pair.loudOpen };
                }
            }
            const reviewFile = directory + id + "/independent.json";
            if (filename === "report" && fs.existsSync(reviewFile)) {
                try {
                    const review = read(reviewFile);
                    if (review.productionPath === root + "/" + trial.asset + ".mp4") {
                        trial.review = {
                            verdict: review.verdict,
                            limitations: review.limitations,
                            recommendations: review.recommendations,
                            clockMismatch: Date.parse(review.reviewedAtUtc) > fs.statSync(reviewFile).mtimeMs + 60000,
                        };
                    }
                } catch {
                    // A reviewer may still be writing. Retry on the next page load.
                }
            }
            reports.push(trial);
            break;
        }
    }
    return reports.sort((a, b) => b.started.localeCompare(a.started));
}

function studioBrief(cycles) {
    const desk = researchDesk(cycles, test ? root + "/games" : "data/games");
    const jobs = root + "/automation-runs";
    const records = fs.existsSync(jobs) ? fs.readdirSync(jobs).filter(name => /^[\dTZ-]+\.md$/.test(name)).sort() : [];
    const latest = records.at(-1);
    const skipped = latest && /outcome: skipped/i.test(fs.readFileSync(jobs + "/" + latest, "utf8"));
    const queue = test ? [] : pending(root).map(({id, hypothesis}) => ({id, hypothesis}));
    const state = fs.existsSync(root + "/STOP") ? "Stop requested" :
        worker?.exitCode === null ? "Rendering" : queue.length ? "Work queued" : "Queue clear";
    return {...desk, queue, state, lastLab: latest ? {file:latest, skipped} : null};
}

let worker;
function tick() {
    if (worker || fs.existsSync(root + "/STOP")) return;
    try {
        if (!pending(root).length) return;
        const log = fs.openSync(root + "/schedule.log", "a");
        fs.writeSync(log, new Date().toISOString() + " starting continuous queue\n");
        worker = spawn(process.execPath, ["studio/loop.mjs"], { windowsHide: true, stdio: ["ignore", log, log] });
        worker.once("close", (code) => {
            fs.writeSync(log, "exit " + code + "\n");
            fs.closeSync(log);
            worker = null;
        });
    } catch (error) {
        console.error("Queue unavailable", error.message);
    }
}
server.listen(test ? 4188 : 4187, "127.0.0.1", () => {
    console.log("http://" + host);
    // Keep the existing Startup shortcut working after the scheduler upgrade.
    if (process.argv.includes("--continuous") || process.argv.includes("--nightly")) {
        setInterval(tick, 15000);
        tick();
    }
});
