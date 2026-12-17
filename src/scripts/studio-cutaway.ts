import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const directory = 'exports/studio/match/';
const source = process.argv.includes('--cast') ? 'cast' : process.argv.includes('--callback') ? 'callback' : 'rally';
const output = { cast: 'four-seats', callback: 'final-table', rally: 'illustrated' }[source];
const timeline: { kind: string; word?: string; t: number; duration: number }[] = JSON.parse(
    readFileSync(directory + source + '.json', 'utf8'),
).timeline;
const guess = timeline.find((cue) => cue.kind === 'guess' && cue.word === 'ROUND');
assert(guess);
// Keep the original lower third and return to the authoritative board before the flip.
const start = guess.t + 0.45;
const end = guess.t + guess.duration;
const filter =
    '[1:v]scale=1088:612,pad=1280:612:96:0:color=0x101526[painting];' +
    `[0:v][painting]overlay=enable='between(t,${start},${end})'`;
execFileSync(
    'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
    [
        '-v',
        'error',
        '-y',
        '-i',
        directory + source + '.mp4',
        '-i',
        directory + 'table.png',
        '-filter_complex',
        filter,
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-threads',
        '4',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-movflags',
        '+faststart',
        directory + output + '.mp4',
    ],
    { timeout: 180000, stdio: 'inherit' },
);
