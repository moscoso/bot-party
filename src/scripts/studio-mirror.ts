import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import type { Match } from './studio-five-show.ts';

const folder = 'exports/studio/match/';
const paths = [1, 2].map((index) => folder + 'five-series-' + index + '-rivals');
const [top, bottom]: Match[] = paths.map((path) => JSON.parse(readFileSync(path + '.json', 'utf8')));
assert.notEqual(top.source, bottom.source);
assert.equal(top.timeline.length, bottom.timeline.length);
assert.deepEqual(top.history, bottom.history.map((hand) => ({
    ...hand, moves: [...hand.moves].reverse(), scores: [...hand.scores].reverse(),
})));

// Retain the top game's audio and timing. Map the silent lower game onto each corresponding cue.
const segments = top.timeline.map((beat, index) => {
    const other = bottom.timeline[index];
    assert.equal(beat.round, other.round);
    assert.equal(beat.reveal, other.reveal);
    // Round absolute boundaries so ten individually rounded durations cannot accumulate drift.
    const frames = Math.ceil((beat.t + beat.duration) * 24) - Math.ceil(beat.t * 24);
    return '[1:v]trim=start=' + other.t + ':duration=' + other.duration +
        ',setpts=(PTS-STARTPTS)*' + beat.duration / other.duration +
        ',fps=24,tpad=stop_mode=clone:stop_duration=1,trim=end_frame=' + frames + '[beat' + index + ']';
});
const labels = segments.map((_, index) => '[beat' + index + ']').join('');
const filters = [
    ...segments,
    labels + 'concat=n=' + segments.length + ':v=1:a=0,fps=24,tpad=stop_mode=clone:stop_duration=1[lower]',
    '[0:v]pad=960:604:0:0:color=0x14262d,' +
        "drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='TOP  •  COMMENTARY       /       BELOW  •  SECOND GAME IN SYNC':" +
        'fontsize=23:fontcolor=white:x=(w-tw)/2:y=560[upper]',
    '[upper][lower]vstack=inputs=2:shortest=1[video]',
];
const ffmpeg = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';
const output = folder + 'mirror-rivals-sync.mp4';
execFileSync(ffmpeg, [
    '-n', '-v', 'error', ...paths.flatMap((path) => ['-i', path + '.mp4']),
    '-filter_complex', filters.join(';'), '-map', '[video]', '-map', '0:a',
    '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'copy', output,
]);
execFileSync(ffmpeg, ['-v', 'error', '-xerror', '-i', output, '-f', 'null', '-']);


