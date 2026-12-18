import { expect, it } from 'vitest';
import { rankRetorts } from './studio-retorts';

function line(seq: number, playerId: string, text: string, scope = 'public') {
    return { seq, type: 'player.spoke', visibility: { scope }, data: { playerId, text } };
}

const lines = [line(1, 'A', 'Unquestionable evidence'), line(2, 'B', 'Unquestionable evidence?'),
    line(3, 'C', 'Where is the evidence?')];

it('ranks a public vote against the earlier speaker ahead of a closer lexical match', () => {
    const ballot = { seq: 5, type: 'vote.cast', visibility: { scope: 'public' }, data: { voterId: 'C', choice: 'A' } };
    expect(rankRetorts(lines)[0].reply.player).toBe('B');
    expect(rankRetorts([...lines, ballot])[0]).toMatchObject({ reply: { player: 'C' }, votedAgainstSpeaker: 5 });
    expect(rankRetorts([...lines, { ...ballot, visibility: { scope: 'private' } }])).toEqual(rankRetorts(lines));
    expect(rankRetorts([{ ...ballot, seq: 0 }, ...lines])).toEqual(rankRetorts(lines));
});

it('abstains on self repetition and keeps hidden words out of results', () => {
    expect(rankRetorts([lines[0], line(2, 'A', 'evidence'), line(3, 'C', 'evidence', 'private')])).toEqual([]);
});
