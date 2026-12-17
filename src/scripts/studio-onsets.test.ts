import { it, expect } from 'vitest';
import { findOnsets } from './studio-onsets';

it('distinguishes a separate burst from uninterrupted speech and the silent control', () => {
    const pcm = new Int16Array(16000);
    const cues = [{ start: 0, text: 'Example', duration: 1 }];
    pcm.fill(6000, 5280);
    expect(findOnsets(pcm, cues).findings).toEqual([]);
    pcm.fill(7000, 1280, 2240);
    expect(findOnsets(pcm, cues).findings).toEqual([{ cue: 0, at: 0.08, burst: 0.06, gap: 0.19, resume: 0.33 }]);
    pcm.fill(7000, 2240, 5280);
    expect(findOnsets(pcm, cues).findings).toEqual([]);
});

it('does not count unmeasurable windows as screened dialogue', () => {
    const pcm = new Int16Array(16000);
    expect(
        findOnsets(pcm, [
            { t: 0, duration: 1 },
            { t: 0.9, text: 'End', duration: 1 },
        ]).checked,
    ).toBe(0);
});
