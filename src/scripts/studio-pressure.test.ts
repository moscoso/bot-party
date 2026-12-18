import { it, expect } from 'vitest';
import { rankPressure } from './studio-pressure';

function fixture(): Parameters<typeof rankPressure>[0] {
    const seats = ['A', 'B', 'C'].map((id) => ({ id, model: 'fixture', provider: 'demo' }));
    const speech = [
        ['B', 'A, what role?'],
        ['A', 'Wait.'],
        ['A', 'Who sent you?'],
        ['C', 'A, still no role?'],
        ['A', 'Interesting.'],
    ];
    const rows = [
        ...speech.map(([playerId, text]) => ({ type: 'player.reacted', data: { playerId, text } })),
        ...seats.map(({ id }) => ({ type: 'vote.cast', data: { voterId: id, choice: id === 'B' ? 'C' : 'B' } })),
        { type: 'vote.tallied', data: { counts: { B: 2, C: 1 } } },
        { type: 'player.revealed', data: { playerId: 'A', role: 'Villager' } },
        { type: 'game.ended', data: {} },
    ];
    return {
        gameType: 'onuw',
        id: 'fixture',
        seats,
        events: rows.map((row, seq) => ({ ...row, seq, visibility: { scope: 'public' } })),
    };
}

it('ranks repeated pressure without consulting revealed roles or requiring a wolf', () => {
    const game = fixture();
    const leads = rankPressure(game);
    expect(leads).toMatchObject([{ seat: 'A', questions: [0, 3], ballots: 0, response: 1 }]);
    game.events[9].data.role = 'Werewolf';
    expect(rankPressure(game)).toEqual(leads);
    game.events[3].visibility.scope = 'private';
    expect(rankPressure(game)).toEqual([]);
});

it('rejects missing ballots, repeated questioners and incomplete games', () => {
    const game = fixture();
    game.events[3].data.playerId = 'B';
    expect(rankPressure(game)).toEqual([]);
    for (const seq of [5, 6, 7, 8, 10]) {
        const partial = fixture();
        partial.events[seq].visibility.scope = 'private';
        expect(rankPressure(partial)).toEqual([]);
    }
});
