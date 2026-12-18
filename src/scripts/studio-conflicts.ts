import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

interface Move {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: {
        role?: string;
        detail?: string;
        label?: string;
        playerId?: string;
        text?: string;
        entries?: { key: string; value: string }[];
        office?: string;
        round?: number;
        claim?: string;
        voterId?: string;
        ballot?: string;
        choice?: string;
        policy?: string;
        chaos?: boolean;
    };
}
interface RecordGame {
    id: string;
    gameType: string;
    events: Move[];
    seats: { id: string; provider: string }[];
}
interface Lead {
    kind: string;
    events: number[];
    players: string[];
    detail: string;
    priority: number;
}
const sorted = (value: string) => [...value].sort().join('');

export function conflicts(game: RecordGame) {
    const rows = game.events.filter((e) => e.visibility.scope === 'public');
    const leads: Lead[] = [];
    const deck = rows
        .find((e) => e.type === 'board.status' && e.data.entries?.some((entry) => entry.key === 'deck'))
        ?.data.entries?.find((entry) => entry.key === 'deck')?.value;
    const unique = deck?.split(', ').filter((role) => /^[A-Za-z]+$/.test(role)) ?? [];
    // Public role labels are allegations only. A change can reflect a legitimate swap.
    const claimed = new Map<string, { who: string; seq: number; role: string }>();
    if (game.gameType === 'onuw') {
        for (const { seq, type, data } of rows) {
            if (type !== 'player.spoke' || !data.playerId || !data.text) continue;
            const role = data.label?.match(/^claims ([A-Za-z]+)$/)?.[1];
            if (!role) continue;
            const who = data.playerId;
            const old = claimed.get(who);
            if (old?.role === role) continue;
            if (old)
                leads.push({
                    kind: 'changed-story',
                    players: [who],
                    events: [old.seq, seq],
                    detail: old.role + ' to ' + role,
                    priority: 4,
                });
            if (unique.includes(role)) {
                for (const other of claimed.values()) {
                    if (other.who === who || other.role !== role) continue;
                    const ballots = rows.filter(
                        (e) =>
                            e.seq > seq &&
                            e.type === 'vote.cast' &&
                            e.data.ballot === 'final' &&
                            [who, other.who].includes(e.data.voterId ?? ''),
                    );
                    const same =
                        ballots.length === 2 &&
                        ballots[0].data.voterId !== ballots[1].data.voterId &&
                        !!ballots[0].data.choice &&
                        ballots[0].data.choice === ballots[1].data.choice;
                    // A single card can be claimed at two different times. Look for reciprocal
                    // public reveals before describing the claimants as opponents.
                    const reveal = (id: string) =>
                        rows.find((e) => e.type === 'player.revealed' && e.data.playerId === id && e.seq > seq);
                    const first = reveal(other.who),
                        second = reveal(who);
                    const exchanged =
                        first?.data.role &&
                        second?.data.role &&
                        first.data.role !== second.data.role &&
                        first.data.detail === 'dealt ' + second.data.role &&
                        second.data.detail === 'dealt ' + first.data.role &&
                        [first.data.role, second.data.role].includes(role);
                    const evidence = exchanged ? [first.seq, second.seq] : [];
                    leads.push({
                        kind: exchanged ? 'reciprocal-reveal' : 'shared-label',
                        events: [other.seq, seq, ...ballots.map((e) => e.seq), ...evidence],
                        players: [other.who, who],
                        detail: role,
                        priority: exchanged && same ? 6 : 3,
                    });
                }
            }
            claimed.set(who, { who, seq, role });
        }
    }
    for (const { seq, type, data } of rows) {
        if (game.gameType === 'onuw' && type === 'player.spoke' && data.text && data.playerId) {
            const who = data.playerId;
            const line = data.text.replaceAll('’', "'");
            const role = line.match(/\bI(?:'m| am| was dealt) (?:the )?([a-z]+)/i)?.[1];
            if (
                role &&
                unique.some((r) => r.toLowerCase() === role.toLowerCase()) &&
                new RegExp(
                    '\\b(?:checked|saw|peeked|looked at) (?:the )?cent(?:er|re)[^.!?]{0,50}\\b' + role + '\\b',
                    'i',
                ).test(line)
            ) {
                leads.push({ kind: 'unique-role', events: [seq], players: [who], detail: role, priority: 4 });
            }
            const target = line.match(/(?:^|[.!?]\s+)(?:everybody |I |let's )?vote (?:for )?([a-z]+-\d+)\b/i)?.[1];
            const vote = rows.find(
                (e) => e.seq > seq && e.type === 'vote.cast' && e.data.ballot === 'final' && e.data.voterId === who,
            );
            if (target && vote?.data.choice && game.seats.some((s) => s.id === target) && vote.data.choice !== target)
                leads.push({
                    kind: 'vote-pivot',
                    events: [seq, vote.seq],
                    players: [who, target, vote.data.choice],
                    detail: 'Appeal differs from final ballot. Check for intervening information.',
                    priority: 2,
                });
        }
        if (
            game.gameType !== 'secret-hitler' ||
            type !== 'secret-hitler.claim' ||
            data.office !== 'president' ||
            !data.playerId ||
            !data.round
        )
            continue;
        const parts = data.claim?.match(/^([FL]{3})→([FL]{2})$/);
        if (!parts) continue;
        const [, hand, pass] = parts;
        const partner = rows.find(
            (e) => e.type === type && e.data.round === data.round && e.data.office === 'chancellor',
        );
        const government = rows.find((e) => e.type === 'secret-hitler.government' && e.data.round === data.round);
        const enacted =
            government &&
            rows.find(
                (e) => e.type === 'secret-hitler.policy' && e.seq > government.seq && e.seq < seq && !e.data.chaos,
            );
        if (![0, 1, 2].some((i) => sorted(hand.slice(0, i) + hand.slice(i + 1)) === sorted(pass)))
            leads.push({
                kind: 'impossible-pass',
                events: [seq],
                players: [data.playerId],
                detail: data.claim!,
                priority: 5,
            });
        if (
            partner?.data.claim &&
            partner.data.playerId &&
            /^[FL]{2}$/.test(partner.data.claim) &&
            sorted(pass) !== sorted(partner.data.claim)
        )
            leads.push({
                kind: 'disputed-hand',
                events: [seq, partner.seq],
                players: [data.playerId, partner.data.playerId],
                detail: pass + ' versus ' + partner.data.claim,
                priority: 3,
            });
        if (enacted?.data.policy && !pass.includes(enacted.data.policy[0].toUpperCase()))
            leads.push({
                kind: 'policy-conflict',
                events: [enacted.seq, seq],
                players: [data.playerId],
                detail: pass + ' versus ' + enacted.data.policy,
                priority: 5,
            });
    }
    return leads.sort((a, b) => b.priority - a.priority);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const games = readdirSync('data/games')
        .filter((f) => /^[a-f0-9-]{36}\.json$/.test(f))
        .map((file) => {
            const game: RecordGame = JSON.parse(readFileSync('data/games/' + file, 'utf8'));
            const supported =
                ['onuw', 'secret-hitler'].includes(game.gameType) &&
                game.id + '.json' === file &&
                game.seats.every((s) => s.provider !== 'demo');
            return { id: game.id, supported, leads: supported ? conflicts(game) : [] };
        });
    const raw = JSON.stringify({ version: 4, games }, null, 2);
    const key = createHash('sha256').update(raw).digest('hex').slice(0, 16);
    mkdirSync('exports/studio/conflicts', { recursive: true });
    const file = 'exports/studio/conflicts/' + key + '.json';
    if (!existsSync(file)) writeFileSync(file, raw, { flag: 'wx' });
    console.log(key, JSON.stringify(games.map((g) => [g.id.slice(0, 8), g.leads])));
}
