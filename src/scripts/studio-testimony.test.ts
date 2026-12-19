import { expect, it } from 'vitest';
import { testimony } from './studio-testimony.ts';

const visibility = { scope: 'public' };
const statement = { seq: 1, visibility, type: 'player.spoke', data: { playerId: 'A', text: 'I suspect GPT-2.' } };
const target = { seq: 2, visibility, type: 'secret-hitler.execution', data: { target: 'A', wasHitler: false } };
const reveal = { seq: 3, visibility, type: 'secret-hitler.execution', data: { target: 'GPT-2', wasHitler: true } };

it('requires all three public events in order and matches complete seat labels', () => {
    expect(testimony([statement, target, reveal])[0]).toMatchObject({
        confirmed: true,
        shot: true,
        statement: 1,
        reveal: 3,
    });
    for (const seq of [1, 2, 3])
        expect(
            testimony(
                [statement, target, reveal].map((e) =>
                    seq === e.seq ? { ...e, visibility: { scope: 'private' } } : e,
                ),
            ),
        ).toEqual([]);
    expect(testimony([{ ...statement, seq: 4 }, target, reveal])).toEqual([]);
    expect(
        testimony([{ ...statement, data: { playerId: 'A', text: 'I suspect GPT-20.' } }, target, reveal]),
    ).toEqual([]);
});

it('preserves a mistaken mention and distinguishes a vote against the witness from elimination', () => {
    const vote = { seq: 2, visibility, type: 'vote.cast', data: { choice: 'A', ballot: 'final', voterId: 'B' } };
    const result = { seq: 3, visibility, type: 'player.revealed', data: { playerId: 'GPT-2', team: 'village' } };
    expect(testimony([statement, vote, result])[0]).toMatchObject({ confirmed: false, shot: false, vote: null });
});
