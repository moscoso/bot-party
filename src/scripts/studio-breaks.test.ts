import { expect, test } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { speechBreak } from './studio-breaks.ts';
import { producerObservation } from './studio-reviews.ts';

test('a clause break needs audible material on both sides', () => {
    const samples = new Int16Array(24000).fill(1200);
    samples.fill(0, 9600, 14400);
    const cue = { t: 0, duration: 3, text: 'Who voted? Just Claude.' };
    expect(speechBreak(samples, cue)).toMatchObject({ boundary: 2, resume: 1.8, seconds: 0.6 });
    expect(speechBreak(samples, { ...cue, text: 'Who voted for Claude?' })).toBeUndefined();
    expect(speechBreak(samples.fill(0, 0, 9600), cue)).toBeUndefined();
});

test('producer excerpts must match the reviewed file and fit its duration', () => {
    const folder = mkdtempSync(join(tmpdir(), 'studio-window-'));
    try {
        const film = { asset: 'match/test', sha256: 'original', seconds: 10 };
        const note = {
            role: 'producer',
            hash: film.sha256,
            windows: ['2-4'],
            productionPath: 'exports/studio/match/test.mp4',
            verdict: 'clear',
            limitations: 'excerpt',
        };
        writeFileSync(join(folder, 'producer.json'), JSON.stringify(note));
        expect(producerObservation(folder, film)?.windows).toEqual(note.windows);
        expect(producerObservation(folder, { ...film, sha256: 'replacement' })).toBeUndefined();
        expect(producerObservation(folder, { ...film, seconds: 3 })).toBeUndefined();
    } finally {
        rmSync(folder, { recursive: true });
    }
});
