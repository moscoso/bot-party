import { readdirSync, readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export interface DuelEvent {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: {
        playerId?: string;
        text?: string;
        choice?: string;
        voterId?: string;
        role?: string;
        counts?: Record<string, number>;
        outcome?: string;
        reason?: string;
        winningTeams?: string[];
    };
}
export interface DuelGame {
    id: string;
    gameType: string;
    events: DuelEvent[];
    seats: { id: string; model: string }[];
}

// A ballot establishes stakes. It does not tell us which line persuaded anyone.
export function findDuels(game: DuelGame) {
    if (game.gameType !== 'onuw') return [];
    const events = game.events.filter((e) => e.visibility.scope === 'public');
    const tally = events.find((e) => e.type === 'vote.tallied');
    if (!tally || !events.some((e) => e.type === 'game.ended' && e.seq > tally.seq)) return [];
    const ballots = events.filter((e) => e.type === 'vote.cast' && e.seq < tally.seq);
    const speech = events.filter((e) => e.type === 'player.spoke' && e.data.text && e.seq < ballots[0]?.seq);
    const results = [];
    for (const vote of ballots) {
        const { voterId: a, choice: b } = vote.data;
        if (!a || !b || a === b) continue;
        const reverse = ballots.find((e) => e.data.voterId === b && e.data.choice === a);
        if (!reverse) continue;
        const mentions = (text: string, name: string) =>
            text
                .toLowerCase()
                .split(/[^a-z0-9-]+/)
                .includes(name.toLowerCase());
        for (const [i, first] of speech.entries()) {
            if (first.data.playerId !== a || !mentions(first.data.text!, b)) continue;
            const j = speech.findIndex((e, n) => n > i && e.data.playerId === b);
            if (j < 0 || j - i > 4) continue;
            const reply = speech[j];
            const last = speech.slice(j + 1, j + 5).find((e) => e.data.playerId === a && mentions(e.data.text!, b));
            const words = [first, reply, ...(last ? [last] : [])].reduce(
                (n, e) => n + e.data.text!.split(/\s+/).length,
                0,
            );
            const direct = mentions(reply.data.text!, a);
            const question = first.data.text!.includes('?');
            const score =
                4 * Number(direct) + 3 * Number(question) + 2 * Number(!!last) + 2 * Number(j === i + 1) - words / 30;
            results.push({
                source: game.id,
                a,
                b,
                seq: [first.seq, reply.seq, ...(last ? [last.seq] : [])],
                ballot: [vote.seq, reverse.seq],
                tally: tally.seq,
                direct,
                question,
                words,
                score,
            });
        }
    }
    return results.sort((a, b) => b.score - a.score || a.seq[0] - b.seq[0]);
}

export function scanDuels() {
    const rows = [];
    for (const file of readdirSync('data/games').sort()) {
        if (!/^[a-f0-9-]{36}\.json$/.test(file)) continue;
        const raw = readFileSync('data/games/' + file);
        const game = JSON.parse(raw.toString());
        if (game.id + '.json' !== file || game.gameType !== 'onuw') continue;
        rows.push({ source: game.id, hash: createHash('sha256').update(raw).digest('hex'), hits: findDuels(game) });
    }
    return rows;
}
export function saveDuelSearch() {
    const rows = scanDuels();
    const code = readFileSync(new URL(import.meta.url));
    const key = createHash('sha256').update(code).update(JSON.stringify(rows)).digest('hex').slice(0, 16);
    const folder = 'exports/studio/duel-search/' + key;
    mkdirSync(folder, { recursive: true });
    if (!existsSync(folder + '/raw.json')) {
        writeFileSync(folder + '/selector.ts', code);
        writeFileSync(folder + '/raw.json', JSON.stringify(rows, null, 2));
    }
    return { key, rows };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { key, rows } = saveDuelSearch();
    console.log(
        key,
        rows.map((r) => [r.source.slice(0, 8), r.hits.length, r.hits[0]?.seq]),
    );
}
