import type { GameRecord } from "../engine";

/** Event types that are bookkeeping, not part of a readable transcript */
const SKIP = new Set(["decision.requested", "decision.resolved", "ai.created", "ai.exchange", "board.status", "player.status", "session.ended"]);

/**
 * A readable Markdown transcript. Secrets (night info, roles, AI plans) are included
 * only when `spoilers` is set; the public version reads like the game did at the table.
 */
export function buildTranscript(record: GameRecord, { spoilers = true, plans = false } = {}): string {
    const lines: string[] = [];
    const date = new Date(record.startedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
    lines.push(`# ${record.gameName} - ${date}`, "");
    lines.push("## Players", "");
    for (const seat of record.seats) {
        const who = seat.kind === "human" ? "human" : [seat.model ?? seat.provider, seat.personality && seat.personality !== "neutral" ? seat.personality : ""].filter(Boolean).join(", ");
        const role = spoilers ? ` - ${record.outcome.roles[seat.id]?.role ?? "?"}` : "";
        lines.push(`- **${seat.name}** (${who})${role}`);
    }
    lines.push("", "## Game", "");

    for (const e of record.events) {
        if (SKIP.has(e.type) || !e.text) continue;
        if (e.type === "player.thought" && !plans) continue;
        if (e.visibility.scope !== "public" && !spoilers) continue;
        const text = e.text.replace(/^\n/, "");
        lines.push(text.startsWith("— ") ? `\n### ${text.replace(/—/g, "").trim()}\n` : `${text}  `);
    }

    lines.push("", "## Result", "", `${record.outcome.reason}.`);
    if (record.recap) lines.push("", "## Recap", "", `**${record.recap.headline}**`, "", record.recap.summary);
    return lines.join("\n") + "\n";
}
