import { expect, it } from 'vitest';
import { findHolds } from './studio-holds';

it('requires quiet and stillness together and retains a qualifying end interval', () => {
    const frames = new Uint8Array(96 * 54 * 24);
    const audio = new Int16Array(6 * 8000);
    expect(findHolds(audio, frames)).toEqual([{ start: 0, end: 6, seconds: 6 }]);
    audio.fill(12000, 8000, 10000);
    frames.fill(180, 96 * 54 * 14);
    expect(findHolds(audio, frames)).toEqual([
        { start: 1.25, end: 3.5, seconds: 2.25 },
        { start: 3.75, end: 6, seconds: 2.25 },
    ]);
    audio.fill(12000);
    expect(findHolds(audio, frames)).toEqual([]);
});
