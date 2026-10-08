import type { DramaReport, GameDefinition, GameRecord, Moment } from "../engine";

/** At most this many close votes count, so a game with a vote every round (Secret Hitler) doesn't max out on them alone */
const MAX_CLOSE_VOTES = 3;

/** Moments any game can produce: close votes, underdog wins, a lively table */
function genericMoments(record: GameRecord): Moment[] {
    const moments: Moment[] = [];
    const close: Moment[] = [];
    for (const e of record.events) {
        if (e.type !== "vote.tallied") continue;
        const counts = Object.values(e.data.counts as Record<string, number>);
        const total = counts.reduce((a, b) => a + b, 0);
        if (total >= 3 && e.data.margin <= 1) {
            close.push({ seq: e.seq, weight: e.data.margin === 0 ? 15 : 10, title: e.data.margin === 0 ? "Deadlocked vote" : "Knife-edge vote", detail: `${e.data.title} ${e.data.outcome}`.trim() });
        }
    }
    // Deadlocks first, then the earliest
    moments.push(...close.sort((a, b) => b.weight - a.weight || a.seq - b.seq).slice(0, MAX_CLOSE_VOTES));

    const { winners, winningTeams } = record.outcome;
    const ended = record.events.find(e => e.type === "game.ended");
    if (ended && winners.length > 0 && winners.length < record.seats.length / 2) {
        moments.push({ seq: ended.seq, weight: 15, title: "Underdog win", detail: `${winningTeams.join(" and ")} won with ${winners.length} of ${record.seats.length} players` });
    }

    const reactions = record.events.filter(e => e.type === "player.reacted");
    if (reactions.length >= 4) {
        moments.push({ seq: reactions[0].seq, weight: Math.min(10, reactions.length), title: "Lively table", detail: `${reactions.length} reactions` });
    }
    return moments;
}

/** 0-100 score for how interesting a game was, plus its highlight moments (best first) */
export function scoreDrama(record: GameRecord, game?: GameDefinition<any>): DramaReport {
    let gameMoments: Moment[] = [];
    try {
        gameMoments = game?.findMoments?.(record) ?? [];
    } catch {
        // A game's highlight finder must never break saving or listing records
    }
    const moments = [...genericMoments(record), ...gameMoments].sort((a, b) => b.weight - a.weight || a.seq - b.seq);
    const score = Math.min(100, Math.round(moments.reduce((sum, m) => sum + m.weight, 0)));
    return { score, moments };
}
