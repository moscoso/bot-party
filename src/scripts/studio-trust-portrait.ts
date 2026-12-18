import { orbitSubtitles } from './studio-orbit-release.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { editionPath, registerEdition } from './studio-register-edits.ts';

const root = 'exports/studio/';
const parent = root + 'match/two-seats-host';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const report = read(root + 'cycles/two-seats-host/report.json');
assert.equal(hash(parent + '.mp4'), report.sha256);
assert.equal(hash(parent + '.json'), report.editHash);
const edit = read(parent + '.json');
assert.equal(edit.insert.t, 27);
assert.equal(edit.insert.length, 5.5);
const audio = (file: string) => ff('-i', file, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
const soundtrack = audio(parent + '.mp4');

for (const take of ['portrait', 'contact'] as const) {
    const id = take === 'portrait' ? 'two-seats-portrait' : 'two-seats-contact';
    const folder = root + 'two-seats/' + take;
    const stem = editionPath(id);
    const frames = Array.from({ length: 66 }, (_, index) =>
        hash(folder + '/' + String(index).padStart(4, '0') + '.jpg'),
    );
    // Shift the portrait into the host window. The 24 fps master holds
    // each development frame twice. Explicit bounds prevent a frozen tail.
    const overlay =
        "[1:v]fps=24,setpts=PTS-STARTPTS+27/TB[face];[0:v][face]overlay=500:62:enable='gte(t,27)*lt(t,32.5)'[v]";
    ff(
        '-i',
        parent + '.mp4',
        '-framerate',
        '12',
        '-i',
        folder + '/%04d.jpg',
        '-filter_complex',
        overlay,
        '-map',
        '[v]',
        '-map',
        '0:a',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        stem + '.mp4',
    );
    assert(audio(stem + '.mp4').equals(soundtrack));
    const insert = {
        ...edit.insert,
        picture: 'Staged silent Blender reaction to editorial host. No player emotion inferred.',
        take,
        frames,
        fps: 12,
        rig: ['studio/trust-portrait.py', 'studio/outfit-stage.py', 'studio/discard-stage.py'].map((file) => ({
            file,
            sha256: hash(file),
        })),
    };
    writeFileSync(stem + '.json', JSON.stringify({ ...edit, insert, portraitParent: report.sha256 }, null, 2));
    registerEdition(id);
}

// Each crop shares the same time origin and the baseline supplies the audio.
const preview = root + 'two-seats/acting-comparison';
const columns = ['host', 'portrait', 'contact'];
const { events, line } = orbitSubtitles();
events[events.indexOf('PlayResX: 960')] = 'PlayResX: 1320';
const labels = ['Original listener', 'Double take', 'Hold the gesture'];
for (const [index, label] of labels.entries()) {
    line(0, 5.5, 'Title', '{\\an5\\pos(' + (220 + 440 * index) + ',510)\\fs30}' + label);
}
writeFileSync(preview + '.ass', events.join('\n') + '\n');
const crops = columns.map((_, index) => '[' + index + ':v]crop=440:480:500:62[c' + index + ']');
crops.push('[c0][c1][c2]hstack=inputs=3,pad=1320:540:0:0:0x0f141d,ass=' + preview + '.ass[compare]');
ff(
    ...columns.flatMap((column) => ['-ss', '27', '-i', root + 'match/two-seats-' + column + '.mp4']),
    '-filter_complex',
    crops.join(';'),
    '-map',
    '[compare]',
    '-map',
    '0:a',
    '-t',
    '5.5',
    '-c:v',
    'libx264',
    '-crf',
    '16',
    '-c:a',
    'aac',
    preview + '.mp4',
);
