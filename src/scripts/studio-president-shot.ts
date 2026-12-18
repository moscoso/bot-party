import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { editionPath, registerEdition } from './studio-register-edits.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { ff } from './studio-claims.ts';
import type { DuelGame } from './studio-duel-search.ts';

const root = 'exports/studio/';
const parent = root + 'match/two-seats-loyalty';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const report = read(root + 'cycles/two-seats-loyalty/report.json');
assert.equal(hash(parent + '.mp4'), report.sha256);
assert.equal(hash(parent + '.json'), report.editHash);
const edit = read(parent + '.json');
const game: DuelGame = read('data/games/' + edit.inputs[0].game + '.json');
const event = (seq: number) => game.events.find((e) => e.seq === seq && e.visibility.scope === 'public');
const speech = event(766);
assert.equal(speech?.type, 'player.spoke');
assert.equal(speech?.data.playerId, 'GPT-4');
assert.equal(game.seats.find((s) => s.id === 'GPT-4')?.model, 'gpt-6-luna');
assert.equal(event(767)?.type, 'secret-hitler.execution');
assert.deepEqual(event(767)?.data, { round: 8, president: 'GPT-4', target: 'GPT-2', wasHitler: true });
const from = 246 / 24;
const end = 472 / 24;
if (process.argv.includes('--prepare')) {
    const pcm = ff(
        '-i',
        parent + '.mp4',
        '-ss',
        String(from),
        '-t',
        '9.42',
        '-ar',
        '12000',
        '-ac',
        '1',
        '-f',
        's16le',
        '-',
    );
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    const levels = Array.from({ length: 113 }, (_, i) => {
        const block = samples.slice(i * 1000, i * 1000 + 1000);
        return Math.min(1, Math.sqrt(block.reduce((sum, x) => sum + x * x, 0) / 1000) / 3400);
    });
    mkdirSync(root + 'decision', { recursive: true });
    writeFileSync(root + 'decision/levels.json', JSON.stringify(levels));
    process.exit(0);
}

const folder = root + 'decision-coverage/';
const frames = Array.from({ length: 113 }, (_, i) => hash(folder + String(i).padStart(4, '0') + '.jpg'));
const carry = process.argv.includes('--carry');
const id = carry ? 'two-seats-carry' : 'two-seats-decision';
const stem = editionPath(id);
const continuation = root + 'decision-carry/';
const reaction = carry
    ? Array.from({ length: 20 }, (_, i) => hash(continuation + String(i).padStart(4, '0') + '.jpg'))
    : [];
const { events, line } = orbitSubtitles();
events[events.indexOf('PlayResY: 540')] = 'PlayResY: 604';
line(from, end, 'Title', 'LATER    /    PRESIDENT GPT-4 MUST ELIMINATE ONE PLAYER');
line(from, end, 'Title', '{\\an5\\pos(480,504)}GPT-4    /    PUBLIC SPEECH    /    STAGED ACTION');
const captions: [number, string][] = [
    [from, 'GPT-2, your discarded Liberal'],
    [12.85, 'and convenient investigation'],
    [14.68, 'worry me most.'],
    [16, 'I’m sorry,'],
    [17.03, 'but this is our best shot.'],
];
assert.equal(captions.map((c) => c[1]).join(' '), speech?.data.text);
for (const [i, [at, text]] of captions.entries()) line(at, captions[i + 1]?.[0] ?? end, 'Line', text);
writeFileSync(stem + '.ass', events.join('\n') + '\n');
const graph =
    '[1:v]scale=960:400,pad=960:604:0:62:0x0f141d,fps=24,setpts=PTS-STARTPTS+246[scene];' +
    "[0:v][scene]overlay=enable='between(n,246,471)',ass=" +
    stem +
    (carry
        ? ".ass[base];[2:v]scale=960:400,fps=24,setpts=PTS-STARTPTS+472[reaction];[base][reaction]overlay=0:62:enable='between(n,472,511)'[v]"
        : '.ass[v]');
ff(
    '-i',
    parent + '.mp4',
    '-framerate',
    '12',
    '-i',
    folder + '%04d.jpg',
    ...(carry ? ['-framerate', '12', '-i', continuation + '%04d.jpg'] : []),
    '-filter_complex',
    graph,
    '-map',
    '[v]',
    '-map',
    '0:a',
    '-c:a',
    'copy',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '16',
    '-movflags',
    '+faststart',
    stem + '.mp4',
);
const audio = (file: string) => ff('-i', file + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
assert(audio(parent).equals(audio(stem)));
const decision = {
    from,
    end,
    frames,
    ...(carry ? { reaction, reactionStart: end } : {}),
    parent: report.sha256,
    events: [766, 767],
    captions,
    mode: 'Staged red button and reactions. President chooses the target. No ballot.',
};
writeFileSync(stem + '.json', JSON.stringify({ ...edit, decision }, null, 2));
registerEdition(id);
ff(
    '-ss',
    '9',
    '-i',
    parent + '.mp4',
    '-ss',
    '9',
    '-i',
    stem + '.mp4',
    '-filter_complex',
    '[0:v][1:v]hstack=inputs=2[pair]',
    '-map',
    '[pair]',
    '-map',
    '0:a',
    '-t',
    '12',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-c:a',
    'aac',
    (carry ? continuation : folder) + 'comparison.mp4',
);
