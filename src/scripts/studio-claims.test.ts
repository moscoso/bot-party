import { expect, test } from 'vitest';
import { buttonSound, checkVoters, claimFrame, frameVolume, juryFrame, payoffFrame } from './studio-claims.js';

test('button impact is deterministic, bounded and decays before the host speaks', () => {
    const sound = buttonSound();
    expect(Buffer.from(sound.buffer).equals(Buffer.from(buttonSound().buffer))).toBe(true);
    const peak = (samples: Float32Array) => samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    expect(peak(sound)).toBeLessThan(1);
    expect(peak(sound.slice(0, 500))).toBeGreaterThan(0.2);
    expect(peak(sound.slice(-500))).toBeLessThan(0.001);
});

test('both voters have contact before the buttons move, only one speaks at a time', () => {
    for (let i = 148; i < 401; i++) {
        const { blue, red, press } = juryFrame(i / 12, 0.71);
        expect(blue.voice * red.voice).toBe(0);
        if (press > 0) {
            expect([blue.contact, red.contact, blue.hover, red.hover]).toEqual([1, 1, 0, 0]);
        }
    }
    expect(juryFrame(15, 0.71).red.voice).toBe(0.71);
    expect(juryFrame(29, 0.71).blue.voice).toBe(0.71);
    expect(juryFrame(32, 1).press).toBe(0);
    expect(juryFrame(33, 1).press).toBe(1);
});

test('the shared vote uses public final ballots and the revealed village team', () => {
    const events = [558, 561].map((seq, index) => ({
        seq,
        type: 'vote.cast',
        visibility: { scope: 'public' },
        data: { ballot: 'final', choice: 'Claude-1', voterId: index ? 'GPT-4' : 'GPT-2' },
    }));
    const reveal = {
        seq: 572,
        type: 'player.revealed',
        visibility: { scope: 'public' },
        data: { playerId: 'GPT-4', team: 'village' },
    };
    const game = { events: [...events, reveal] };
    checkVoters(game);
    reveal.visibility.scope = 'private';
    expect(() => checkVoters(game)).toThrow();
    reveal.visibility.scope = 'public';
    events[1].data.choice = 'GPT-2';
    expect(() => checkVoters(game)).toThrow();
});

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
