import { expect, test } from 'vitest';
import { pairedReactions } from './studio-parallels.ts';

function defense(source: string, model: string) {
    const pitch = { seat: 'X', model: 'defender', seq: 1, text: 'Vote Y!' };
    return {
        source,
        pitch,
        role: 'Werewolf',
        votes: 3,
        total: 4,
        evidence: [1],
        replies: ['Remarkable!', 'Suspicious.'].map((text, i) => ({ text, seq: i + 2, seat: String(i), model })),
    };
}
test('discovers unseen terms only across games and models', () => {
    const a = defense('one', 'a');
    expect(pairedReactions(a, defense('two', 'b'))?.words).toEqual(['remarkable', 'suspicious']);
    expect(pairedReactions(a, defense('one', 'b'))).toBeUndefined();
    expect(pairedReactions(a, defense('two', 'a'))).toBeUndefined();
});
test('requires two speakers in the same order', () => {
    const a = defense('one', 'a'),
        b = defense('two', 'b');
    b.replies[0].seq = 4;
    expect(pairedReactions(a, b)).toBeUndefined();
    b.replies[0].seq = 2;
    b.replies[0].seat = b.replies[1].seat;
    expect(pairedReactions(a, b)).toBeUndefined();
});
