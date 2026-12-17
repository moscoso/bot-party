import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const folder = 'exports/studio/match/';
const codec = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';

function inspect(edition: string) {
    const base = folder + edition;
    const film = JSON.parse(readFileSync(base + '.json', 'utf8'));
    const audio = execFileSync(codec, [
        '-v', 'error', '-i', base + '.mp4', '-map', '0:a', '-f', 'hash', '-',
    ]).toString().trim();
    return { timeline: film.timeline, audio };
}

const reference = inspect('callback');
const cast = inspect('cast');
assert.deepEqual(cast.timeline, reference.timeline);
assert.equal(cast.audio, reference.audio);
console.log('Identical timelines and decoded audio', cast.audio);

// Compare the first handoff, the other team and the match-point gamble.
for (const [start, seconds] of [[6, 14], [25, 10], [123, 12]]) {
    const inputs = ['callback', 'cast'].flatMap(edition => [
        '-ss', String(start), '-i', folder + edition + '.mp4',
    ]);
    execFileSync(codec, [
        '-v', 'error', '-y', ...inputs, '-t', String(seconds),
        '-filter_complex', '[0:v][1:v]hstack=inputs=2[pair]',
        '-map', '[pair]', '-map', '0:a', '-c:v', 'libx264', '-preset', 'veryfast',
        '-threads', '4', '-crf', '17', '-c:a', 'aac', folder + 'pair-' + start + '.mp4',
    ], { timeout: 60000 });
}
