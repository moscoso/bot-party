import { strict as assert } from "node:assert";
import { once } from "node:events";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { choose } from "./planner.mjs";
import { read, line } from "./capture.mjs";
import { validate } from "./story.mjs";
const plan = read("studio/plan.json");
assert.throws(() => line(44));
assert.throws(() => validate([{ rows: [["invented", 6, [999]]] }]));
const root = fs.mkdtempSync("exports/studio/test-");
assert.equal(choose(plan, [{ kind: "Experiment", note: "Try gaze" }], root)[0].id, "gaze");
const child = spawn(process.execPath, ["studio/server.mjs", "--test"], {
    env: { ...process.env, STUDIO_TEST_ROOT: root },
    stdio: ["ignore", "pipe", "inherit"],
});
try {
    await once(child.stdout, "data", { signal: AbortSignal.timeout(5000) });
    const url = "http://127.0.0.1:4188";
    const post = (origin) =>
        fetch(url + "/feedback", {
            method: "POST",
            headers: { origin, "Content-Type": "application/json" },
            body: JSON.stringify({
                run: "sample",
                pair: "fake",
                choice: "Neither",
                kind: "Experiment",
                again: false,
                note: "gaze",
            }),
        });
    assert.equal((await post("https://example.invalid")).status, 400);
    assert.equal((await post(url)).status, 200);
    assert.equal((await (await fetch(url + "/data")).json()).notes.length, 1);
    for (const p of ["/pilot/private.json", "/../.env", "/data/games"])
        assert.equal((await fetch(url + p)).status, 400);
    console.log("Passed planning, privacy, critic rejection and isolated feedback checks");
} finally {
    child.kill();
}
