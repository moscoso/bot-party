import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { registerPreview } from './studio-previews.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';

const root = 'exports/studio/';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const original = read(root + 'high-five/edit.json');
const archive = root + 'archive/high-five-';
for (const [name, asset] of [
    ['straight', 'straight'],
    ['high-five', 'high-five'],
]) {
    const from = root + 'high-five/' + name + '.mp4';
    const path = archive + asset;
    if (!existsSync(path + '.mp4')) copyFileSync(from, path + '.mp4', constants.COPYFILE_EXCL);
    assert.equal(hash(from), hash(path + '.mp4'));
    const sheet = { ...original, clock: original.timeline.at(-1).end, acting: name };
    if (!existsSync(path + '.json')) writeFileSync(path + '.json', JSON.stringify(sheet, null, 2), { flag: 'wx' });
    assert.deepEqual(read(path + '.json'), sheet);
    registerPreview('high-five-' + asset);
}

function verifiedInput(id: string) {
    const report = read(root + 'cycles/' + id + '/report.json');
    const path = root + report.asset;
    assert.equal(hash(path + '.mp4'), report.sha256);
    assert.equal(hash(path + '.json'), report.editHash);
    return { path, sha256: report.sha256, edit: read(path + '.json') };
}
const main = verifiedInput('high-palm');
const past = verifiedInput('swap-retake');
assert.equal(past.edit.source, main.edit.source);
const earlier = past.edit.cues.find((cue: { eventId: number }) => cue.eventId === 143);
assert(earlier && earlier.role === 'Claude-2');
// Cut on whole 24 fps frames inside pauses on both masters.
const cut = 364 / 24;
const from = 225 / 24;
const duration = 7;
assert(from <= earlier.start && from + duration >= earlier.start + earlier.duration);
const path = archive + 'rewind';
const { events, line } = orbitSubtitles();
line(0, duration, 'Title', 'EARLIER   /   CLAUDE-2 EXPLAINS THE ODDS');
const titles = root + 'high-five/earlier.ass';
writeFileSync(titles, events.join('\n'));
const segments = [
    [0, 0, cut],
    [1, from, duration],
    [0, cut, main.edit.clock - cut],
];
const filters = segments.flatMap(([input, start, length], i) => [
    '[' +
        input +
        ':v]trim=start=' +
        start +
        ':duration=' +
        length +
        ',setpts=PTS-STARTPTS,scale=960:540,setsar=1' +
        (i === 1 ? ',drawbox=x=0:y=0:w=iw:h=50:color=0x0F141D:t=fill,ass=' + titles : '') +
        '[v' +
        i +
        ']',
    '[' +
        input +
        ':a]atrim=start=' +
        start +
        ':duration=' +
        length +
        ',asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=mono[a' +
        i +
        ']',
]);
filters.push('[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[v][a]');
const temporary = root + 'high-five/rewind.mp4';
ff(
    '-i',
    main.path + '.mp4',
    '-i',
    past.path + '.mp4',
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-r',
    '24',
    '-c:v',
    'libx264',
    '-crf',
    '16',
    '-preset',
    'veryfast',
    '-c:a',
    'aac',
    '-movflags',
    '+faststart',
    temporary,
);
const timeline = original.timeline;
assert.equal(timeline[3].seq, 257);
timeline[2].end = cut;
for (const cue of timeline.slice(3)) {
    cue.start += duration;
    cue.end += duration;
}
timeline.splice(3, 0, { seq: 143, start: cut, end: cut + duration, role: earlier.role, text: earlier.text });
const sheet = {
    ...original,
    clock: main.edit.clock + duration,
    acting: 'Delayed high five with earlier theory',
    segments,
    inputs: [main.sha256, past.sha256],
};
if (!existsSync(path + '.mp4')) copyFileSync(temporary, path + '.mp4', constants.COPYFILE_EXCL);
assert.equal(hash(path + '.mp4'), hash(temporary));
if (!existsSync(path + '.json')) writeFileSync(path + '.json', JSON.stringify(sheet, null, 2), { flag: 'wx' });
assert.deepEqual(read(path + '.json'), sheet);
registerPreview('high-five-rewind');
