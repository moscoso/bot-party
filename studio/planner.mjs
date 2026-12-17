import fs from "node:fs";
import { read, line } from "./capture.mjs";
// Rank untested material. New configurations run their registered scenes first.
export function choose(plan, feedback, root) {
    const history = fs
        .readdirSync(root)
        .map((d) => root + "/" + d + "/report.json")
        .filter((f) => fs.existsSync(f))
        .map(read);
    const completed = history.flatMap((r) => r.pairs);
    const candidates = plan.cycles
        .map((c) => {
            const seen = completed.filter((p) => p.name.endsWith("-" + c.candidate + "-pair"));
            const fresh = c.scenes.filter((n) => !seen.some((p) => p.seq === n));
            const alternatives = [107, 165, 119, 154, 73, 148, 137, 90, 79, 67, 97, 113, 130, 160, 84, 124, 106, 142]
                .filter((n) => !seen.some((p) => p.seq === n) && !fresh.includes(n))
                .filter(
                    (n) =>
                        c.id !== "gaze" || line(n).words.some((w) => /^(GPT-[12]|Claude|Gemini)[.,!?]?$/.test(w.text)),
                );
            const interest = feedback.filter(
                (f) => f.kind === "Experiment" && f.note.toLowerCase().includes(c.id),
            ).length;
            const scenes = [...fresh, ...alternatives].slice(0, 2);
            return { ...c, scenes, priority: (fresh.length ? 10 : 0) + Math.min(5, interest) + 1 / (1 + seen.length) };
        })
        .filter((c) => c.scenes.length);
    return candidates.sort((a, b) => b.priority - a.priority).slice(0, 1);
}
