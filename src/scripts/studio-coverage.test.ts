import { expect, it } from 'vitest';
import { replacementCoverage } from './studio-coverage';

it('flags a missing reply even when most frames were replaced', () => {
    const size = 80 * 44;
    const original = Buffer.alloc(size * 120);
    const candidate = Buffer.from(original);
    candidate.fill(40, 0, 110 * size);
    const shots = [
        { name: 'claim', start: 0, end: 110 },
        { name: 'reply', start: 110, end: 120 },
    ];
    expect(replacementCoverage(original, candidate, shots).map((s) => s.covered)).toEqual([true, false]);
    candidate.fill(40);
    expect(replacementCoverage(original, candidate, shots).every((s) => s.covered)).toBe(true);
    expect(() => replacementCoverage(original, candidate, shots.slice(1))).toThrow(/Unexpected change/);
});
