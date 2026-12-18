import { screeningEvidence } from '../src/scripts/studio-reviews.ts';
import { comparisons } from '../src/scripts/studio-comparisons.ts';
import { pending } from "./discovery.mjs";
import { researchDesk } from "../src/scripts/studio-desk.ts";
import http from "node:http";
import { buildLibrary, events, format, localPath, saveTags } from "./library.ts";
import { mediaPath } from "./catalog.ts";
import fs from "node:fs";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const test = process.argv.includes("--test");
const port = test ? 4188 : Number(process.env.BOT_PARTY_STUDIO_PORT || 4187);
const root = test ? process.env.STUDIO_TEST_ROOT : "exports/studio",
    host = "127.0.0.1:" + port;
fs.mkdirSync(root, { recursive: true });
const read = (p) => JSON.parse(fs.readFileSync(p));
const feedback = root + "/feedback.jsonl";
let library;
const server = http.createServer(async (req, res) => {
    try {
        if (req.headers.host !== host) throw Error();
        const p = req.url;
        if (!test && p.startsWith('/library')) {
            res.setHeader('Cache-Control','no-store');
            res.setHeader('X-Content-Type-Options','nosniff');
            res.setHeader('Cross-Origin-Resource-Policy','same-origin');
            res.setHeader('X-Frame-Options','DENY');
            if (req.headers['sec-fetch-site'] === 'cross-site') throw Error();
            if (req.method === 'GET' && p === '/library') {
                res.setHeader('Content-Type','text/html; charset=utf-8');
                return res.end(fs.readFileSync('studio/library.html'));
            }
            res.setHeader('Content-Type','application/json');
            if (req.method === 'GET' && p === '/library/index') {
                library = buildLibrary();
                return res.end(JSON.stringify([...library.values()]));
            }
            const url = new URL(p, 'http://' + host);
            const item = library?.get(url.searchParams.get('path'));
            if (!item) throw Error();
            if (req.method === 'POST' && url.pathname === '/library/tags' &&
                req.headers.origin === 'http://' + host && req.headers['content-type'] === 'application/json') {
                let body = '';
                for await (const chunk of req) {
                    body += chunk;
                    if (body.length > 8192) throw Error();
                }
                saveTags(item, JSON.parse(body));
                return res.end(JSON.stringify(item.tags));
            }
            if (req.method !== 'GET') throw Error();
            if (url.pathname === '/library/events') return res.end(JSON.stringify(events(item)));
            const type = format(item.path);
            if (url.pathname !== '/library/media' || !type) throw Error();
            return stream(req,res,localPath(item),type);
        }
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
                .filter((x) => /^(pilot|gaze|duel|quiz|support|casebook|coaster|match|campaign|dissent|archive|\d{4}-\d\d-\d\d(?:-\d{13})?)$/.test(x))) {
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
        if (!mediaPath.test(p)) throw Error();
        stream(req,res,root+p,format(p));
    } catch {
        res.writeHead(400).end();
    }
});

function stream(req,res,path,type) {
        const size = fs.statSync(path).size;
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
        res.setHeader("Content-Type", type);
        fs.createReadStream(path, { start, end }).on('error', () => res.destroy()).pipe(res);
}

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
            const onsets = directory + id + "/onsets.json";
            if (filename === "report" && fs.existsSync(onsets)) {
                const probe = read(onsets);
                if (probe.hash === trial.sha256 && probe.asset === trial.asset && probe.probe === "speech-onset-v1")
                    trial.onsets = probe.findings;
            }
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
            if (filename === "report") Object.assign(trial, screeningEvidence(directory + id, trial, root));
            reports.push(trial);
            break;
        }
    }
    return reports.sort((a, b) => (b.started || b.finished).localeCompare(a.started || a.finished));
}

function studioBrief(cycles) {
    const desk = researchDesk(cycles, test ? root + "/games" : "data/games");
    const jobs = root + "/automation-runs";
    const records = fs.existsSync(jobs) ? fs.readdirSync(jobs).filter(name => /^[\dTZ-]+\.md$/.test(name)).sort() : [];
    const latest = records.at(-1);
    const record = latest ? fs.readFileSync(jobs + "/" + latest, "utf8") : "";
    const skipped = /outcome: skipped/i.test(record);
    const incomplete = /^#.*incomplete|^Outcome: no creative implementation/im.test(record);
    const queue = test ? [] : continuous ? lastQueue : pending(root).map(({id, hypothesis}) => ({id, hypothesis}));
    const state = fs.existsSync(root + "/STOP") ? "Stop requested" :
        worker?.exitCode === null ? "Rendering" : probeError ? "Queue unavailable" :
        queue.length ? "Work queued" : "Queue clear";
    return {...desk, comparisons: comparisons(root), queue, state, lastLab: latest ? {file:latest, skipped, incomplete} : null};
}

const continuous = !test && (process.argv.includes("--continuous") || process.argv.includes("--nightly"));
const execute = promisify(execFile);
let worker, probing = false, lastQueue = [], probeError = false;
async function tick() {
    if (worker || probing || fs.existsSync(root + "/STOP")) return;
    probing = true;
    try {
        // Reload the complete discovery dependency tree and voice cache without restarting the player.
        const {stdout} = await execute(process.execPath, ["studio/loop.mjs", "--probe"], {
            windowsHide:true, timeout:30000, maxBuffer:1024*1024
        });
        const queue = JSON.parse(stdout);
        if (!Array.isArray(queue)) throw Error("Invalid discovery response");
        lastQueue = queue;
        probeError = false;
        if (!queue.length || fs.existsSync(root + "/STOP")) return;
        const log = fs.openSync(root + "/schedule.log", "a");
        fs.writeSync(log, new Date().toISOString() + " starting continuous queue\n");
        worker = spawn(process.execPath, ["studio/loop.mjs"], { windowsHide: true, stdio: ["ignore", log, log] });
        worker.once("error", (error) => console.error("Worker launch failed", error.message));
        worker.once("close", (code) => {
            fs.writeSync(log, "exit " + code + "\n");
            fs.closeSync(log);
            worker = null;
            // The worker itself drains all eligible work. Allow the next poll to
            // reconcile any changes without spinning when another worker owns the lock.
            if (code === 0) lastQueue = [];
        });
    } catch (error) {
        probeError = true;
        console.error("Queue unavailable", error.message);
    } finally {
        probing = false;
    }
}
server.listen(port, "127.0.0.1", () => {
    console.log("http://" + host);
    // Keep the existing Startup shortcut working after the scheduler upgrade.
    if (continuous) {
        setInterval(tick, 15000);
        tick();
    }
});
