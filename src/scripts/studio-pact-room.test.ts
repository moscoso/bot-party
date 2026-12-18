import { describe, expect, it } from 'vitest';
import { closingReplay, stagePact } from './studio-pact-room.ts';

describe('shared table performance', () => {
    it('keeps public speech on one seat at a time', () => {
        for (let i = 0; i < 126; i++) {
            const { voters, rivals } = stagePact(i, 0.6);
            const levels = [rivals.blue.voice, voters.blue.voice, voters.red.voice, rivals.red.voice];
            expect(levels.filter((level) => level > 0)).toEqual([0.6]);
        }
        expect(stagePact(20, 0.6).voters.red.voice).toBe(0.6);
        expect(stagePact(73, 0.6).rivals.red.voice).toBe(0.6);
        expect(stagePact(108, 0.6).voters.blue.voice).toBe(0.6);
    });
    it('withdraws the offer before the public voting intention', () => {
        expect(stagePact(45, 0).voters.red.reach).toBe(1);
        expect(stagePact(92, 0).voters.red.reach).toBe(0);
        expect(stagePact(73, 0).voters.red.look).toBeGreaterThan(0);
        expect(stagePact(108, 0).voters.red.look).toBeLessThan(0);
    });
});

describe('callback evidence', () => {
    const line = { seq: 17, speaker: 'A', start: 0, end: 1500, caption: 'Together', id: 'same', t: 2 };
    const seats = ['A', 'B', 'C', 'D'];
    const votes: [number, string, string][] = [
        [21, 'A', 'D'],
        [22, 'C', 'A'],
        [23, 'D', 'A'],
        [24, 'B', 'D'],
    ];
    it('ties both labels to the original voters even if ballot order differs', () => {
        expect(closingReplay([line, { ...line, t: 20 }], seats, votes)).toMatchObject({
            first: 36,
            last: 360,
            frames: 27,
            left: 'D',
            right: 'A',
        });
    });
    it('abstains on different audio excerpts or a split within either pair', () => {
        expect(closingReplay([line, { ...line, t: 20, start: 1 }], seats, votes)).toBeUndefined();
        expect(
            closingReplay([line, { ...line, t: 20 }], seats, [...votes.slice(0, 3), [24, 'B', 'A']]),
        ).toBeUndefined();
        expect(closingReplay([line, { ...line, t: 20 }], seats, votes.slice(1))).toBeUndefined();
    });
});
