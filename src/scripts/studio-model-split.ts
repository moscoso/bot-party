import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

interface Election {
    seq: number;
    type: string;
    visibility?: { scope: string };
    data: {
        ja?: string[];
        nein?: string[];
        elected?: boolean;
        target?: string;
        president?: string;
        wasHitler?: boolean;
        playerId?: string;
        team?: string;
        round?: number;
        chancellor?: string;
    };
}
interface Match {
    id: string;
    seats: { id: string; model?: string }[];
    events: Election[];
}

export function modelSplits(game: Match) {
    const seats = new Map(game.seats.map((s) => [s.id, s.model]));
    const events = game.events.filter((e) => e.visibility?.scope === 'public');
    function unanimous(ids: string[]) {
        const model = seats.get(ids[0]);
        return ids.length >= 2 && model && ids.every((id) => seats.get(id) === model) ? model : undefined;
    }
    const results = [];
    for (const e of events) {
        if (e.type !== 'secret-hitler.government') continue;
        const { ja = [], nein = [], president, chancellor, round, elected } = e.data;
        const voters = [...ja, ...nein];
        if (new Set(voters).size !== voters.length || elected !== ja.length > nein.length) continue;
        const yes = unanimous(ja),
            no = unanimous(nein);
        if (!yes || !no || yes === no) continue;
        // Later information only ranks retrospective stories. Never send it back to the players.
        const later = events.filter((event) => event.seq > e.seq);
        const reveal = later.filter((event) => event.type === 'player.revealed' && event.data.team === 'liberal');
        const allies = ja.filter((id) => reveal.some((event) => event.data.playerId === id));
        const decisive = elected && ja.length - 1 <= nein.length + 1;
        const comeback =
            decisive && allies.length === 1
                ? later.find(
                      (event) =>
                          event.type === 'secret-hitler.execution' &&
                          event.data.wasHitler === true &&
                          event.data.president === allies[0],
                  )
                : undefined;
        results.push({
            election: e.seq,
            round,
            president,
            chancellor,
            yes,
            no,
            ja,
            nein,
            decisive,
            comeback: comeback?.seq ?? null,
            score: Number(!!comeback) * 5 + Number(decisive) * 2 + Number(ja.length === nein.length + 1),
        });
    }
    return results.sort((a, b) => b.score - a.score || a.election - b.election);
}

export function scanSplits(path: string) {
    return readdirSync(path)
        .sort()
        .filter((name) => /^[a-f0-9-]{36}\.json$/.test(name))
        .flatMap((name) => {
            const game = JSON.parse(readFileSync(join(path, name), 'utf8'));
            if (game.gameType !== 'secret-hitler' || name !== game.id + '.json') return [];
            return [{ source: game.id, leads: modelSplits(game) }];
        });
}
