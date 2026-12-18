import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { DuelGame } from './studio-duel-search.ts';

interface Remark {
    source: string;
    policyEvent: number;
    score: string;
    seq: number;
    player: string;
    model: string;
    terms: string[];
}

function remarks(game: DuelGame) {
    const result: Remark[] = [];
    let state: Pick<Remark, 'policyEvent' | 'score'> | undefined;
    for (const event of game.events) {
        if (event.visibility.scope !== 'public') continue;
        if (event.type === 'secret-hitler.policy') {
            const data = event.data as { liberal?: number; fascist?: number; policy?: string };
            state =
                Number.isInteger(data.liberal) && Number.isInteger(data.fascist) && data.policy
                    ? { policyEvent: event.seq, score: [data.liberal, data.fascist, data.policy].join('/') }
                    : undefined;
        }
        if (event.type === 'phase.started') state = undefined;
        if (!state || !['player.spoke', 'player.reacted'].includes(event.type)) continue;
        const player = event.data.playerId;
        const seat = game.seats.find((s) => s.id === player);
        if (!player || !seat?.model || !event.data.text) continue;
        const terms = [...new Set(event.data.text.toLowerCase().match(/[a-z]{5,}/g) ?? [])];
        result.push({ ...state, source: game.id, seq: event.seq, player, model: seat.model, terms });
    }
    return result;
}

// Rank unusual shared language, with additional weight for a second speaker
// picking up the word in the same round. A hit is not proof of a joke.
export function matchedRemarks(games: DuelGame[]) {
    const rows = games.flatMap(remarks);
    const terms = new Set(rows.flatMap((row) => row.terms));
    const hits = [];
    for (const term of terms) {
        const uses = rows.filter((row) => row.terms.includes(term));
        for (const score of new Set(uses.map((row) => row.score))) {
            const group = uses.filter((row) => row.score === score);
            const sources = new Set(group.map((r) => r.source));
            if (sources.size < 2 || new Set(group.map((r) => r.model)).size < 2) continue;
            const exchanges = group.filter((r) =>
                group.some(
                    (other) =>
                        other.source === r.source &&
                        other.policyEvent === r.policyEvent &&
                        other.player !== r.player &&
                        other.seq < r.seq,
                ),
            );
            const rank = ((1 + exchanges.length) * group.length) / Math.sqrt(uses.length);
            hits.push({ term, score, rank, uses: uses.length, events: group.map(({ terms, ...ref }) => ref) });
        }
    }
    return hits.sort((a, b) => b.rank - a.rank || a.term.localeCompare(b.term));
}

export function saveMatches() {
    const files = readdirSync('data/games')
        .filter((f) => /^[a-f0-9-]{36}\.json$/.test(f))
        .sort();
    const games = files
        .map((f) => JSON.parse(readFileSync('data/games/' + f, 'utf8')) as DuelGame)
        .filter((g) => g.gameType === 'secret-hitler');
    const report = { sources: games.map((g) => g.id), hits: matchedRemarks(games) };
    const selector = readFileSync(new URL(import.meta.url));
    const key = createHash('sha256').update(selector).update(JSON.stringify(report)).digest('hex').slice(0, 16);
    const folder = 'exports/studio/parallel-audit/' + key;
    mkdirSync(folder, { recursive: true });
    writeFileSync(folder + '/selector.ts', selector);
    writeFileSync(folder + '/ranked.json', JSON.stringify(report, null, 2));
    return { folder, ...report };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const report = saveMatches();
    console.log(report.folder, report.hits.length);
    for (const hit of report.hits.slice(0, 8))
        console.log(
            hit.term,
            hit.score,
            hit.rank,
            hit.events.map((r) => r.seq),
        );
}
