import { test, expect } from 'vitest';
import { dimmerCaptions } from './studio-dimmer-release.ts';
import { readFileSync } from 'node:fs';

test('the lighting cut keeps all spoken words in order and separates the votes', () => {
    const script = JSON.parse(readFileSync('studio/theatre.json', 'utf8'));
    const starts = [0, 2.66, 7.72, 12.24, 16.9, 23.98, 30.72, 34.36, 37.66, 43.73];
    const cues = [18, 7, 8, 9, 10, 11, 12, 15, 16].map((index, i) => ({
        index,
        t: starts[i],
        duration: starts[i + 1] - starts[i],
        speaker: script.lines[index][0],
        text: script.lines[index][1],
    }));
    const pieces = dimmerCaptions(cues);
    const normalize = (s: string) => s.replaceAll(' ', '');
    expect(normalize(pieces.map((p) => p.text).join(''))).toEqual(normalize(cues.map((c) => c.text).join('')));
    expect(pieces.filter((p) => p.from >= 34.36 && p.from < 37.66).map((p) => p.text)).toEqual([
        'Three votes.',
        'One for GPT.',
        'Two for Claude.',
    ]);
    expect(pieces.every((p) => p.from < p.until)).toBe(true);
    expect(() => dimmerCaptions([{ ...cues[4], text: 'Different dialogue' }])).toThrow();
});
