import { it, expect } from 'vitest';
import { missingReplies } from './studio-missing-replies.ts';

const speech = {
    seq: 1,
    type: 'player.spoke',
    visibility: { scope: 'public' },
    data: { playerId: 'A', text: 'B, really?' },
};
const reply = {
    seq: 2,
    type: 'player.reacted',
    visibility: { scope: 'public' },
    data: { playerId: 'B', to: 'A', text: 'Did you say that?', tone: 'playful' },
};

it('returns an addressed public comeback only when the setup is in the cut', () => {
    expect(missingReplies([speech, reply], [1])[0]).toMatchObject({ seq: 2, setup: 1, score: 7 });
    expect(missingReplies([speech, reply], [])).toEqual([]);
    expect(missingReplies([speech, reply], [1, 2])).toEqual([]);
});

it('does not cross a new speech or phase, or include private reactions', () => {
    for (const type of ['player.spoke', 'phase.started', 'game.ended']) {
        expect(missingReplies([speech, { ...speech, seq: 3, type }, reply], [1])).toEqual([]);
    }
    expect(missingReplies([speech, { ...reply, visibility: { scope: 'seat' } }], [1])).toEqual([]);
    expect(missingReplies([speech, { ...reply, data: { ...reply.data, to: 'C' } }], [1])).toEqual([]);
});
