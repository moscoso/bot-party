import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { editionPath, registerEdition } from './studio-register-edits.ts';
import { screeningEvidence } from './studio-reviews.ts';

const root = 'exports/studio/';
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const hash = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');
const reviewed = root + 'cycles/two-seats-cross/';
const report = read(reviewed + 'report.json');
const review = screeningEvidence(reviewed, report).review;
assert(review?.recommendations.some((s) => /game is next aloud/i.test(s)));
assert.equal(hash(root + report.asset + '.mp4'), report.sha256);
const parent = root + 'match/two-seats-straight';
const edit = read(parent + '.json');
const original = read(root + 'cycles/two-seats-straight/report.json');
assert.equal(hash(parent + '.mp4'), original.sha256);
assert.equal(hash(parent + '.json'), original.editHash);
const source = read(edit.inputs[0].file + '.json');
const shot = source.timeline.find((cue: { seq: number }) => cue.seq === 386);
assert.equal(shot.text, 'I saw Liberal on GPT-1.');
assert(/^[0-9a-f]{24}$/.test(shot.id));
const speech = 'data/voice/' + shot.id + '.mp3';
const repair = { seq: 386, sourceAudioHash: hash(speech), from: 0.15, to: 3.18, t: 7.29 };
const name = editionPath('two-seats-name');
// The word aligner ends GPT-1 at 2.325. The actual final syllable
// continues into the pause before the next sentence.
const mix = [
    '[0:a]atrim=end=7.29,asetpts=N/SR/TB[a]',
    '[1:a]atrim=start=0.15:end=3.18,asetpts=N/SR/TB,aresample=48000,afade=t=out:st=3:d=0.03[b]',
    '[0:a]atrim=start=10.32,asetpts=N/SR/TB[c]',
    '[a][b][c]concat=n=3:v=0:a=1[m]',
].join(';');
ff(
    '-i',
    parent + '.mp4',
    '-i',
    speech,
    '-filter_complex',
    mix,
    '-map',
    '0:v',
    '-map',
    '[m]',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    name + '.mp4',
);
const repaired = { ...edit, repair, parentHash: original.sha256, reviewHash: report.sha256 };
writeFileSync(name + '.json', JSON.stringify(repaired, null, 2));

const host = read(root + 'two-seats/takes.json').takes[0];
assert.equal(host.text, 'Game B. Same model, same seat. Would you trust G P T Two this time?');
assert.equal(host.duration, 5.2);
assert.equal(host.role, 'Host');
assert(/^[a-f0-9]{16}\.wav$/.test(host.file));
const voice = root + 'two-seats/' + host.file;
const output = editionPath('two-seats-host');
const { line, events } = orbitSubtitles();
events[events.indexOf('PlayResY: 540')] = 'PlayResY: 604';
const length = 5.5;
const split = 27;
line(0, length, 'Title', '{\\an4\\pos(54,120)\\fs39}GAME B');
line(0.7, length, 'Line', '{\\an4\\pos(54,213)\\fs48}GPT-6 LUNA');
line(1.6, length, 'Line', '{\\an4\\pos(54,279)\\fs33}SEAT    /    GPT-2');
line(2.7, length, 'Line', '{\\an4\\pos(54,416)\\fs32}Would you trust this voter?');
line(0, length, 'Title', '{\\an4\\pos(54,562)\\fs23}HOST    /    SEPARATE GAME');
writeFileSync(output + '.ass', events.join('\n') + '\n');
const montage = [
    '[0:v]trim=end=27,setpts=PTS-STARTPTS[v0]',
    '[0:a]atrim=end=27,asetpts=N/SR/TB[a0]',
    '[1:v]trim=start=10.8:duration=5.5,setpts=PTS-STARTPTS,crop=284:310:488:54,scale=440:480,setsar=1,pad=960:604:500:62:0x0f141d,ass=' +
        output +
        '.ass[v1]',
    '[2:a]aresample=48000,aformat=channel_layouts=mono,adelay=120,apad,atrim=duration=5.5,asetpts=N/SR/TB[a1]',
    '[0:v]trim=start=27,setpts=PTS-STARTPTS[v2]',
    '[0:a]atrim=start=27,asetpts=N/SR/TB[a2]',
    '[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[v][a]',
].join(';');
ff(
    '-i',
    name + '.mp4',
    '-i',
    edit.inputs[1].file + '.mp4',
    '-i',
    voice,
    '-filter_complex',
    montage,
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-c:v',
    'libx264',
    '-crf',
    '17',
    '-preset',
    'veryfast',
    '-c:a',
    'aac',
    '-movflags',
    '+faststart',
    output + '.mp4',
);
const timeline = edit.timeline.map((cue: { t: number; table: number }) => ({
    ...cue,
    t: cue.t + (cue.table === 1 ? length : 0),
}));
writeFileSync(
    output + '.json',
    JSON.stringify(
        {
            ...repaired,
            timeline,
            clock: edit.clock + length,
            insert: {
                t: split,
                length,
                host,
                voiceHash: hash(voice),
                picture: 'Staged listener insert from input B, 10.8–16.3 seconds. Reused before discussion.',
            },
        },
        null,
        2,
    ),
);
for (const id of ['two-seats-name', 'two-seats-host'] as const) registerEdition(id);
