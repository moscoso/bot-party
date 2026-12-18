import { expect, test } from 'vitest';
import type { DuelGame } from './studio-duel-search.ts';
import { delayedChallenge, splitQuestion } from './studio-openings.ts';

test('replays only inside a pause and preserves all words and the downstream clock', () => {
    const cue = fixture('Why? Nobody does that.').timeline[1];
    cue.start = 0;
    expect(() => splitQuestion(cue, 11)).toThrow('No suitable question pause');
    for (const word of cue.words.slice(1)) {
        word.startMs += 600;
        word.endMs += 600;
    }
    const { first, last, frame } = splitQuestion(cue, 11);
    expect(first.text + ' ' + last.text).toBe(cue.text);
    expect(first.duration).toBe(frame / 24);
    expect(last.start + last.duration).toBeCloseTo(cue.duration + 11);
    expect(last.words[0].startMs).toBeGreaterThan(0);
});

function fixture(reply: string) {
    const timeline = ['I saw blue.', reply].map((text, i) => ({
        playerId: i ? 'B' : 'A',
        seq: i + 1,
        start: i * 8,
        duration: 4,
        text,
        words: text.split(' ').map((word, j) => ({ text: word, startMs: j * 400, endMs: j * 400 + 150 })),
    }));
    const game: DuelGame = {
        id: 'fixture',
        gameType: 'test',
        seats: [],
        events: timeline.map(({ seq, playerId, text }) => ({
            seq,
            type: 'player.spoke',
            visibility: { scope: 'public' },
            data: { playerId, text: text + ' More words.' },
        })),
    };
    return { game, timeline };
}

test('a named challenge can follow a short public excerpt', () => {
    const { game, timeline } = fixture('Wait. A, why blue?');
    expect(delayedChallenge(game, timeline)).toMatchObject({ target: 'A', index: 1, speaker: 'B', at: 8.4 });
    timeline[1].words[0].endMs = 390;
    expect(delayedChallenge(game, timeline)).toBeUndefined();
});

test('direct disputes can start with a statement', () => {
    const { game, timeline } = fixture('Wrong, A. I saw red.');
    expect(delayedChallenge(game, timeline)?.index).toBe(0);
    game.events[0].visibility.scope = 'private';
    expect(delayedChallenge(game, timeline)).toBeUndefined();
});

test('ignores private replies and captions that differ from the speech', () => {
    const { game, timeline } = fixture('A, why blue?');
    game.events[1].visibility.scope = 'private';
    expect(delayedChallenge(game, timeline)).toBeUndefined();
    game.events[1].visibility.scope = 'public';
    timeline[1].words[1].text = 'what';
    expect(delayedChallenge(game, timeline)).toBeUndefined();
});
