import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

interface PublicMove {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: {
        round?: number;
        ja?: string[];
        nein?: string[];
        president?: string;
        target?: string;
        winners?: string[];
        wasHitler?: boolean;
    };
}
interface Game {
    id: string;
    seats: { id: string; model: string }[];
    events: PublicMove[];
}

// Require a complete model split, followed by the elimination of a fellow voter.
// A shared ballot does not imply a shared faction or coordination.
export function reversals(game: Game) {
    const events = game.events.filter((e) => e.visibility.scope === 'public');
    const models = new Map(game.seats.map((s) => [s.id, s.model]));
    const ending = events.find((e) => e.type === 'game.ended');
    if (!ending?.data.winners) return [];
    const winners = ending.data.winners;
    const leads = [];
    for (const vote of events.filter((e) => e.type === 'secret-hitler.government')) {
        const { ja = [], nein = [] } = vote.data;
        if (
            Math.min(ja.length, nein.length) < 2 ||
            new Set([...ja, ...nein]).size !== models.size ||
            ja.length + nein.length !== models.size
        )
            continue;
        const same = (group: string[]) =>
            group.every((id) => models.has(id) && models.get(id) === models.get(group[0]));
        if (!same(ja) || !same(nein) || models.get(ja[0]) === models.get(nein[0])) continue;
        for (const action of events.filter((e) => e.type === 'secret-hitler.execution' && e.seq > vote.seq)) {
            const { president, target } = action.data;
            if (!president || !target || president === target) continue;
            const bloc = ja.includes(president) ? ja : nein;
            if (!bloc.includes(target) || !winners.includes(president) || winners.includes(target)) continue;
            leads.push({
                source: game.id,
                vote: vote.seq,
                round: vote.data.round,
                ja,
                nein,
                action: action.seq,
                president,
                target,
                finalRound: action.data.round,
                wasHitler: action.data.wasHitler,
                winners,
                end: ending.seq,
            });
        }
    }
    return leads;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const results = readdirSync('data/games')
        .filter((f) => /^[a-f0-9-]{36}\.json$/.test(f))
        .map((file) => {
            const game = JSON.parse(readFileSync('data/games/' + file, 'utf8'));
            return { source: game.id, leads: reversals(game) };
        });
    mkdirSync('exports/studio/divide', { recursive: true });
    writeFileSync('exports/studio/divide/scan.json', JSON.stringify(results, null, 2));
    console.log(results.flatMap((r) => r.leads));
}
