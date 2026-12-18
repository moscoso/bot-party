import { expect, test } from 'vitest';
import { interviewFrame } from './studio-interview.js';

test('the hand grips the microphone through the entire redirect', () => {
    for (let frame = 72; frame <= 78; frame++) {
        expect(interviewFrame(frame / 12, 0.7).red.grip).toBe(1);
    }
    expect(interviewFrame(6, 0).microphone).toBeGreaterThan(0);
    expect(interviewFrame(6.5, 0).microphone).toBeLessThan(0);
});

test('offscreen challengers leave both players silent and the ballot precedes the reveal', () => {
    expect(interviewFrame(4, 1).blue.voice).toBe(1);
    expect(interviewFrame(7, 1).red.voice).toBe(1);
    const reaction = interviewFrame(12, 1);
    expect([reaction.blue.voice, reaction.red.voice]).toEqual([0, 0]);
    expect(interviewFrame(20, 0).unmask).toBe(0);
    expect(interviewFrame(21, 0).unmask).toBe(1);
});
