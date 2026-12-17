import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { matchPattern } from './studio-five-producer.ts';

const root = 'exports/studio/match/';
const codec = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';
const files = [1, 2].map((series) => root + 'five-series-' + series + '-close');
interface Shot {
    t: number;
    duration: number;
    reveal: boolean;
}
const [first, second] = files.map((path) => JSON.parse(readFileSync(path + '.json', 'utf8')));
assert.equal(matchPattern(first.history), matchPattern(second.history));
assert.notDeepEqual(first.history, second.history);
assert.equal(first.fps, 24);
assert.equal(second.fps, 24);

// Keep the top broadcast intact. Re-time only the lower image between matched cues.
// Preserve the first half-second of every flip at native speed.
const frameBytes = (640 * 296 * 3) / 2;
const lower = execFileSync(
    codec,
    [
        '-v',
        'error',
        '-i',
        files[1] + '.mp4',
        '-an',
        '-vf',
        'crop=960:444:0:0,scale=640:296',
        '-pix_fmt',
        'yuv420p',
        '-f',
        'rawvideo',
        '-',
    ],
    { maxBuffer: 256 * 1024 * 1024, timeout: 30000 },
);
const count = Math.ceil(first.clock * first.fps);
const aligned = Buffer.alloc(count * frameBytes);
for (let n = 0; n < count; n++) {
    const t = n / first.fps;
    const index = first.timeline.filter((shot: Shot) => shot.t <= t).length - 1;
    const a: Shot = first.timeline[index];
    const b: Shot = second.timeline[index];
    const age = t - a.t;
    const fixed = a.reveal ? 0.5 : 0;
    const mapped = age < fixed ? age : fixed + ((age - fixed) * (b.duration - fixed)) / (a.duration - fixed);
    const frame = Math.min(Math.ceil((b.t + b.duration) * 24) - 1, Math.floor((b.t + mapped) * 24));
    assert.equal(lower.copy(aligned, n * frameBytes, frame * frameBytes, (frame + 1) * frameBytes), frameBytes);
}
execFileSync(
    codec,
    [
        '-v',
        'error',
        '-y',
        '-i',
        files[0] + '.mp4',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'yuv420p',
        '-s',
        '640x296',
        '-framerate',
        '24',
        '-i',
        '-',
        '-filter_complex',
        '[0:v]scale=640:360[top];[top][1:v]vstack=inputs=2[view]',
        '-map',
        '[view]',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-preset',
        'veryfast',
        '-threads',
        '4',
        '-t',
        String(first.clock),
        root + 'rematch.mp4',
    ],
    { input: aligned, timeout: 90000 },
);
