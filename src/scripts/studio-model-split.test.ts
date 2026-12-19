import { expect, it } from 'vitest';
import { modelSplits } from './studio-model-split.ts';

const seats = ['A', 'B', 'C', 'D', 'E'].map((id, i) => ({ id, model: i < 3 ? 'one' : 'two' }));
const visibility = { scope: 'public' };
const election = {
    seq: 1,
    type: 'secret-hitler.government',
    visibility,
    data: { ja: ['A', 'B', 'C'], nein: ['D', 'E'], elected: true },
};
const reveal = { seq: 3, type: 'player.revealed', visibility, data: { playerId: 'B', team: 'liberal' } };
const ending = { seq: 2, type: 'secret-hitler.execution', visibility, data: { president: 'B', wasHitler: true } };
const game = { id: 'fixture', seats, events: [election, ending, reveal] };
it('finds a pivotal split and excludes a hidden team from the retrospective result', () => {
    expect(modelSplits(game)[0]).toMatchObject({ yes: 'one', no: 'two', comeback: 2 });
    expect(
        modelSplits({ ...game, events: [election, ending, { ...reveal, visibility: { scope: 'private' } }] })[0]
            .comeback,
    ).toBeNull();
});
it('rejects mixed model groups, repeated voters and private tallies', () => {
    expect(modelSplits({ ...game, seats: [{ id: 'A', model: 'two' }, ...seats.slice(1)] })).toEqual([]);
    expect(
        modelSplits({ ...game, events: [{ ...election, data: { ...election.data, ja: ['A', 'A', 'C'] } }] }),
    ).toEqual([]);
    expect(modelSplits({ ...game, events: [{ ...election, visibility: { scope: 'private' } }] })).toEqual([]);
});
