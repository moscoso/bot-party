import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';

export interface ShotRange {
    name: string;
    start: number;
    end: number;
}

// Detect an insert that silently falls back to old footage mid-scene. This checks
// coverage only. It cannot tell whether a character actually looks consistent.
export function replacementCoverage(original: Buffer, candidate: Buffer, shots: ShotRange[]) {
    const size = 80 * 44;
    assert.equal(original.length, candidate.length);
    assert.equal(original.length % size, 0);
    const totals = shots.map((shot) => ({ ...shot, changed: 0, longestGap: 0 }));
    const runs = shots.map(() => 0);
    for (let offset = 0; offset < original.length; offset += size) {
        const frame = offset / size;
        const index = shots.findIndex((shot) => frame >= shot.start && frame < shot.end);
        let difference = 0;
        for (let pixel = offset; pixel < offset + size; pixel++) {
            difference += Math.abs(original[pixel] - candidate[pixel]);
        }
        if (index < 0) {
            assert(difference / size < 3, 'Unexpected change at frame ' + frame);
            continue;
        }
        if (difference / size > 4) {
            totals[index].changed++;
            runs[index] = 0;
        } else {
            totals[index].longestGap = Math.max(totals[index].longestGap, ++runs[index]);
        }
    }
    return totals.map((shot) => ({
        ...shot,
        covered: shot.changed >= (shot.end - shot.start) * 0.9 && shot.longestGap <= 3,
    }));
}

export function checkTheoryShots(baseline: string, candidate: string) {
    const frames = (file: string) =>
        ff('-i', file, '-vf', 'scale=80:44', '-pix_fmt', 'gray', '-f', 'rawvideo', '-');
    return replacementCoverage(frames(baseline), frames(candidate), [
        { name: 'accusation', start: 393, end: 509 },
        { name: 'reaction', start: 509, end: 565 },
        { name: 'reply', start: 565, end: 633 },
    ]);
}
