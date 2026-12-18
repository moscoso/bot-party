import { test, expect } from 'vitest';
import { matchedRemarks } from './studio-matched-remarks.ts';
import type { DuelGame } from './studio-duel-search.ts';

function game(id: string, blue = 2, scope = 'public', model = id): DuelGame {
    const events = [
        {
            seq: 1,
            type: 'secret-hitler.policy',
            visibility: { scope: 'public' },
            data: { liberal: blue, fascist: 1, policy: 'liberal' },
        },
        { seq: 2, type: 'player.spoke', visibility: { scope }, data: { playerId: 'a', text: 'A lucky comet!' } },
        { seq: 3, type: 'player.reacted', visibility: { scope }, data: { playerId: 'b', text: 'Comet spotted.' } },
    ];
    return {
        id,
        gameType: 'secret-hitler',
        seats: [
            { id: 'a', model },
            { id: 'b', model },
        ],
        events,
    } as DuelGame;
}
test('a shared metaphor with a reply outranks a common word at equal scores', () => {
    const hits = matchedRemarks([game('a'), game('b')]);
    expect(hits.map((h) => h.term)).toEqual(['comet', 'lucky', 'spotted']);
    expect(hits[0].events).toHaveLength(4);
});
test('exclude private remarks, repeated files, unmatched scores and single-model overlaps', () => {
    const a = game('a');
    for (const b of [a, game('b', 3), game('b', 2, 'private'), game('b', 2, 'public', 'a')]) {
        expect(matchedRemarks([a, b])).toEqual([]);
    }
});
test('a phase boundary clears policy context', () => {
    const b = game('b');
    b.events.splice(1, 0, { seq: 1.5, type: 'phase.started', visibility: { scope: 'public' }, data: {} });
    expect(matchedRemarks([game('a'), b])).toEqual([]);
});
