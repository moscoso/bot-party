import { expect, it } from 'vitest';
import { auditExchange } from './studio-legacy-audit';
import { rankEchoes } from './studio-legacy-echo';

const game = {
    players: ['Alice', 'Bob', 'Cara'].map(name => ({ name, isSpy: name === 'Bob' })),
    turns: [{ asker: 'Alice', target: 'Bob', question: 'What do you hear?', answer: 'Nothing.' }],
    endReason: 'Spy correctly guessed the location!',
};

it('keeps a direct address mismatch out of the cut even if the spy answered', () => {
    const turns = [{ ...game.turns[0], question: 'Hey, Cara, where is Bob?' }];
    expect(auditExchange({ ...game, turns })).toEqual({
        warnings: [{ position: 1, addressed: 'Cara', recordedResponder: 'Bob' }],
        candidates: [],
    });
});

it('requires a correct guess and preserves the actual recorded response', () => {
    expect(auditExchange(game).candidates[0]).toMatchObject({ responder: 'Bob', answer: 'Nothing.' });
    expect(auditExchange({ ...game, endReason: 'Spy guessed wrong!' }).candidates).toEqual([]);
});

it('does not count a speaker repeating their own words or the same exchange', () => {
    const turn = { askerId: 'A', targetId: 'B', question: 'Tickets?', answer: 'Tickets.' };
    expect(rankEchoes([turn])).toEqual([]);
    expect(rankEchoes([turn, { ...turn, answer: 'No.' }])).toHaveLength(1);
});
