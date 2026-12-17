import { read, replay } from "./capture.mjs";
import assert from "node:assert/strict";
const record = read("data/games/99a292c9-3a24-4520-8f8d-a72661a726e6.json");
export const publicRows = record.events
    .filter(
        (e) =>
            e.visibility.scope === "public" &&
            [
                "session.started",
                "phase.started",
                "player.spoke",
                "player.reacted",
                "vote.cast",
                "vote.tallied",
                "player.revealed",
                "narration",
                "game.ended",
            ].includes(e.type) &&
            e.text,
    )
    .map(({ seq, text }) => ({ seq, text: text.trim() }));
export const decisions = record.events
    .filter((e) => e.type === "decision.resolved")
    .map((e) => ({
        seq: e.seq,
        seat: e.data.playerId,
        kind: e.data.kind,
        choice: e.data.values,
        context: record.events
            .filter(
                (x) =>
                    x.seq < e.seq &&
                    (publicRows.some((p) => p.seq === x.seq) ||
                        (["player.briefed", "onuw.info"].includes(x.type) && x.data.playerId === e.data.playerId)),
            )
            .map((x) => ({ seq: x.seq, text: x.text })),
    }));
export const takes = [67, 73, 79, 84, 90, 97, 119, 160];
const result = [166, 167, 184, 185, 186, 187, 188, 189, 190, 191, 192, 193, 194, 196, 198];
export const cuts = {
    raw: publicRows,
    table: select([1, 60, ...takes, ...result]),
    sprint: select([1, 60, 67, 73, 79, 90, 97, 119, 188, 189, 190, 191, 192, 193, 194, 198]),
};
function select(ids) {
    return ids.map((seq) => {
        const row = publicRows.find((x) => x.seq === seq);
        assert(
            row &&
                replay.events.some(
                    (e) => e.seq === seq && e.visibility.scope === "public" && e.text.trim() === row.text,
                ),
        );
        return row;
    });
}
export const metrics = Object.entries(cuts).map(([name, rows]) => {
    const ids = rows.map((x) => x.seq);
    assert.deepEqual(
        [...new Set(ids)].sort((a, b) => a - b),
        ids,
    );
    for (const id of [67, 73, 79, 90, 97, 119, 188, 191, 192, 193, 194, 198]) assert(ids.includes(id));
    const turns = rows.filter((r) => r.seq >= 67 && r.seq <= 165 && !r.text.startsWith("—"));
    return {
        name,
        ids,
        omitted: publicRows.filter((x) => !ids.includes(x.seq)).map((x) => x.seq),
        words: rows.reduce((n, r) => n + r.text.split(/\s+/).length, 0),
        turns: turns.length,
        repeated: turns.filter((x) => /bait|costume|bazinga|overalls/i.test(x.text)).map((x) => x.seq),
    };
});
export const highlights = record.drama.score;
export function validate(review) {
    for (const c of review) {
        assert(c.rubric && c.model && c.version && c.input && c.settings);
        for (const [id, score, refs, plus, minus, effect, test, severity, confidence] of c.rows) {
            assert(
                id &&
                    Number.isInteger(score) &&
                    score >= 1 &&
                    score <= 5 &&
                    plus &&
                    minus &&
                    effect &&
                    test &&
                    ["low", "medium", "high"].includes(severity) &&
                    confidence >= 0 &&
                    confidence <= 1,
            );
            assert(
                refs.length &&
                    refs.every((n) => (c.input === "seat" ? record.events : publicRows).some((x) => x.seq === n)),
            );
        }
    }
    return review;
}
