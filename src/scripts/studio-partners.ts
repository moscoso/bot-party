import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

interface Move {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: {
        president?: string;
        chancellor?: string;
        round?: number;
        elected?: boolean;
        ja?: string[];
        nein?: string[];
        choice?: string;
        voterId?: string;
        ballot?: string;
        playerId?: string;
        to?: string;
        policy?: string;
        chaos?: boolean;
    };
}

// A voter rejects a pairing, takes the presidency and immediately re-nominates
// the same partner. This need not contradict their earlier position.
export function changesOfPartner(events: Move[]) {
    const visible = events.filter((e) => e.visibility?.scope === 'public').sort((a, b) => a.seq - b.seq);
    const votes = visible.filter((e) => e.type === 'secret-hitler.government');
    return votes.flatMap((vote, i) => {
        const next = votes[i + 1];
        if (!next || vote.data.elected !== false || next.data.elected !== true) return [];
        const { round, president, chancellor, ja, nein } = next.data;
        const previous = vote.data.president;
        if (
            !round ||
            vote.data.round !== round - 1 ||
            !president ||
            !chancellor ||
            !previous ||
            previous === president ||
            chancellor !== vote.data.chancellor ||
            president === chancellor ||
            !ja?.includes(president) ||
            !nein ||
            !vote.data.nein?.includes(president)
        )
            return [];
        const reason = visible.find(
            (e) =>
                e.seq < vote.seq &&
                e.type === 'vote.cast' &&
                e.data.ballot === 'election-' + (round - 1) &&
                e.data.voterId === president &&
                e.data.choice === 'Nein',
        );
        const middle = visible.filter((e) => e.seq > vote.seq && e.seq < next.seq);
        const offer = middle.find(
            (e) => e.type === 'player.spoke' && e.data.playerId === president && e.data.to === chancellor,
        );
        if (!reason || !offer) return [];
        const reply = middle.find(
            (e) =>
                e.seq > offer.seq &&
                e.type === 'player.reacted' &&
                e.data.playerId === chancellor &&
                e.data.to === president,
        );
        const after = visible.filter((e) => e.seq > next.seq && e.seq < (votes[i + 2]?.seq ?? Infinity));
        const enacted = after.find(
            (e) =>
                e.type === 'secret-hitler.policy' &&
                e.data.president === president &&
                e.data.chancellor === chancellor &&
                e.data.chaos === false,
        );
        if (!enacted) return [];
        const report = after.find(
            (e) => e.seq > enacted.seq && e.type === 'player.spoke' && e.data.playerId === president,
        );
        return [
            {
                previous,
                president,
                chancellor,
                round,
                reason: reason.seq,
                rejected: vote.seq,
                offer: offer.seq,
                reply: reply?.seq ?? null,
                accepted: next.seq,
                unanimous: nein.length === 0,
                policy: enacted.seq,
                report: report?.seq ?? null,
            },
        ];
    });
}

export function scanPartners(folder = 'data/games') {
    if (!existsSync(folder)) return [];
    return readdirSync(folder)
        .filter((f) => /^[0-9a-f-]{36}\.json$/.test(f))
        .sort()
        .map((file) => {
            const bytes = readFileSync(join(folder, file));
            const game = JSON.parse(bytes.toString('utf8'));
            const supported = game.gameType === 'secret-hitler' && Array.isArray(game.events);
            return {
                source: file.slice(0, -5),
                sha256: createHash('sha256').update(bytes).digest('hex'),
                supported,
                leads: supported ? changesOfPartner(game.events) : [],
            };
        });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const scan = scanPartners();
    const version = createHash('sha256')
        .update(readFileSync(process.argv[1]))
        .update(JSON.stringify(scan))
        .digest('hex')
        .slice(0, 16);
    const folder = 'exports/studio/partners';
    mkdirSync(folder, { recursive: true });
    const file = join(folder, version + '.json');
    if (!existsSync(file)) writeFileSync(file, JSON.stringify({ scan, version }, null, 2), { flag: 'wx' });
    console.log(
        file,
        scan.filter((r) => r.supported).map((r) => [r.source, r.leads.length]),
        scan.flatMap((r) => r.leads),
    );
}
