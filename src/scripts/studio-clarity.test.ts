import { expect, it } from 'vitest';
import { inspectWords } from './studio-clarity';
import { correctiveDirection } from './studio-retake';

it('flags a missing callback even at a low character error rate and bounds repeat takes', () => {
    const cues = ['Do the math', 'The math checks out', 'Betrayed by my own math homework!'].map((text, t) => ({
        text,
        t,
        duration: 1,
    }));
    const last = inspectWords(cues, [
        [0, 0.3, 'DO THE MATH'],
        [1, 1.3, 'THE MATH CHECKS OUT'],
        [2, 2.6, 'BETRAYED BY MY OWN MASS HOMEWORK'],
    ])[2];
    expect(last.errorRate).toBeLessThan(0.1);
    expect(last.repeated).toEqual(['math']);
    expect(correctiveDirection(8, 'math')?.id).toEqual(correctiveDirection(8, last.repeated[0])?.id);
    expect(correctiveDirection(8, 'mass')).toBeUndefined();
    expect(correctiveDirection(8, 'math; write')).toBeUndefined();
});

it('catches a changed probability even if most of the sentence agrees', () => {
    const cues = [{ t: 2, duration: 4, text: 'Two-in-three you are holding a wolf right now.', eventId: 192 }];
    const result = inspectWords(cues, [
        [1, 1.3, 'BEFORE'],
        [2, 2.5, 'TWO'],
        [2.6, 2.9, 'AND'],
        [3, 3.3, 'THREE'],
        [3.4, 5, 'YOU ARE HOLDING A WOLF RIGHT NOW'],
        [6, 7, 'NEXT'],
    ]);
    expect(result[0].flags).toEqual(['ambiguous odds']);
    expect(result[0].eventId).toEqual(192);
    expect(result[0].heard).not.toContain('NEXT');
});

it('handles split words and number formatting, keeping unrecognized speech separate', () => {
    const result = inspectWords(
        [
            { start: 0, duration: 1, text: 'Sunblock 4!' },
            { start: 1, duration: 2, caption: 'A missed line' },
        ],
        [[0, 0.5, 'SUN BLOCK FOUR']],
    );
    expect(result[0].errorRate).toBe(0);
    expect(result[1].flags).toEqual(['no recognized words']);
});
