import { expect, test } from 'vitest';
import { coverageFrame, roomFrame } from './studio-room.js';

test('the closer cameras keep the original pairs on their respective sides', () => {
    for (const [time, side] of [
        [6, -1],
        [16, 1],
        [24, -1],
        [30, 1],
        [37, -1],
    ]) {
        const frame = coverageFrame(time, 1);
        expect(Math.sign(frame.aim[0])).toBe(side);
        expect(frame.camera[1]).toBeLessThan(-5);
        const seats = [frame.claims.blue, frame.claims.red, frame.voters.blue, frame.voters.red];
        expect(seats.filter((seat) => seat.voice > 0)).toHaveLength(time === 37 ? 0 : 1);
    }
    expect(coverageFrame(37, 1).claims.red.spin).toBe(1);
});

test('camera cutaways preserve public speaker identity and silent reactions', () => {
    for (const [t, speaker] of [
        [2, 0],
        [9, 1],
        [12.26, -1],
        [20.6, 3],
        [21.68, -1],
        [22.4, 0],
    ]) {
        const { claims, voters } = roomFrame(t, 0.72);
        const cast = [claims.blue, claims.red, voters.blue, voters.red];
        expect(cast.map((c) => c.voice)).toEqual(cast.map((_, i) => (i === speaker ? 0.72 : 0)));
    }
});

test('the center cutaway shows attention and leaves the vote unpressed', () => {
    const { claims, voters } = roomFrame(9, 1);
    expect(voters.press).toBe(0);
    expect(claims.red.look).toBeGreaterThan(0);
    expect(voters.blue.look).toBeLessThan(0);
    expect(claims.red.spin).toBe(0);
});
