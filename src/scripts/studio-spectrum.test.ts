import { expect, it } from 'vitest';
import { victoryPose } from './studio-spectrum.ts';

it('holds the shared contact plane briefly before the two hands separate', () => {
    const frames = Array.from({ length: 68 }, (_, i) => victoryPose(i));
    const contact = frames
        .map((frame, i) => ({ ...frame.spectrum, i }))
        .filter(({ clue, gemini }) => clue === 1 && gemini === 1);
    expect(contact.map(({ i }) => i)).toEqual([17, 18, 19, 20]);
    expect(frames.at(-1)?.spectrum).toMatchObject({ clue: 0, gemini: 0 });
    expect(frames[16].spectrum.bands.every((level) => level === 0)).toBe(true);
    expect(frames.at(-1)?.spectrum.bands.every((level) => level === 1)).toBe(true);
    for (const { rivals, voters } of frames) {
        expect([rivals.blue, rivals.red, voters.blue, voters.red].every((seat) => seat.voice === 0)).toBe(true);
    }
});

it('lets the losing side answer after the winners release', () => {
    const poses = Array.from({ length: 68 }, (_, i) => victoryPose(i, true).spectrum);
    expect(poses[40]).toMatchObject({ clue: 0, gemini: 0, offer: 1, accept: 0 });
    expect(poses[50]).toMatchObject({ offer: 1, accept: 1 });
    expect(poses[67]).toMatchObject({ offer: 0, accept: 0 });
    expect(victoryPose(50).spectrum).not.toHaveProperty('offer');
});
