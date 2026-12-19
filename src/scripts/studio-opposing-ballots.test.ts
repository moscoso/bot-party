import { expect, it } from 'vitest';
import { opposingBallots } from './studio-opposing-ballots';

function match() {
    const seats = ['A', 'B', 'C', 'D'].map((id, i) => ({ id, model: i < 2 ? 'left' : 'right' }));
    return {
        seats,
        events: seats.map(({ id }, i) => ({
            visibility: { scope: 'public' },
            type: 'vote.cast',
            data: { ballot: 'final', voterId: id, choice: i < 2 ? 'C' : 'A' },
        })),
    };
}

it('groups votes by recorded model regardless of seat labels or event order', () => {
    const game = match();
    game.events.reverse();
    expect(opposingBallots(game)).toEqual([
        { model: 'right', target: 'A', voters: ['C', 'D'] },
        { model: 'left', target: 'C', voters: ['A', 'B'] },
    ]);
});

it('abstains on hidden, duplicate or split votes', () => {
    const hidden = match();
    hidden.events[1].visibility.scope = 'private';
    expect(opposingBallots(hidden)).toBeUndefined();
    const duplicate = match();
    duplicate.events.push(duplicate.events[0]);
    expect(opposingBallots(duplicate)).toBeUndefined();
    const split = match();
    split.events[1].data.choice = 'D';
    expect(opposingBallots(split)).toBeUndefined();
});
