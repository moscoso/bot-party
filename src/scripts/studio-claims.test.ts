import { expect, test } from 'vitest';
import { claimFrame, frameVolume, payoffFrame } from './studio-claims.js';

test('an incomplete final frame reads the remaining audio and pads with silence', () => {
    const audio = Buffer.alloc(2004);
    audio.writeInt16LE(32767, 2002);
    expect(frameVolume(audio, 0)).toBe(0);
    expect(frameVolume(audio, 1)).toBeCloseTo(0.213, 2);
    expect(frameVolume(audio, 2)).toBe(0);
});

test('only the claimant speaks during the thanks and the false claim turns after the vote', () => {
    const thanks = payoffFrame(25.5, 0.9);
    expect([thanks.blue.voice, thanks.red.voice]).toEqual([0.9, 0]);
    expect(thanks.red.spin).toBe(0);
    const ending = payoffFrame(37, 1);
    expect([ending.blue.voice, ending.red.voice]).toEqual([0, 0]);
    expect(ending.red.spin).toBe(1);
    expect(ending.blue.shock).toBe(1);
});

test('the duplicate appears after the interruption, then the original claimant checks their paddle', () => {
    const first = claimFrame(4, 0.8);
    expect([first.blue.paddle, first.red.paddle]).toEqual([1, 0]);
    expect([first.blue.voice, first.red.voice]).toEqual([0.8, 0]);
    const copy = claimFrame(6.55, 0.8);
    expect([copy.blue.paddle, copy.red.paddle]).toEqual([1, 1]);
    expect([copy.blue.voice, copy.red.voice]).toEqual([0, 0.8]);
    expect(copy.blue.shock).toBe(1);
    expect(claimFrame(7.5, 0.8).blue.paddle).toBeLessThan(0.6);
});

test('neither claimant mouths the offscreen wolf’s words', () => {
    for (let frame = 149; frame < 202; frame++) {
        const { blue, red } = claimFrame(frame / 12, 1);
        expect([blue.voice, red.voice]).toEqual([0, 0]);
    }
});
