import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { editionPath, registerEdition } from './studio-register-edits.ts';
import type { DuelGame } from './studio-duel-search.ts';

const root = 'exports/studio/';
const parent = root + 'match/two-seats-carry';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const report = read(root + 'cycles/two-seats-carry/report.json');
assert.equal(hash(parent + '.mp4'), report.sha256);
assert.equal(hash(parent + '.json'), report.editHash);
const edit = read(parent + '.json');
const game: DuelGame = read('data/games/' + edit.inputs[0].game + '.json');
const visible = game.events.filter((e) => e.visibility.scope === 'public');
const event = (seq: number) => visible.find((e) => e.seq === seq);
for (const [seq, player, claim, model] of [
    [360, 'GPT-2', 'FFL→FF', 'gpt-6-luna'],
    [366, 'Claude-1', 'FF', 'claude-opus-5-5'],
] as const) {
    assert.equal(game.seats.find((s) => s.id === player)?.model, model);
    assert.equal(event(seq)?.type, 'secret-hitler.claim');
    assert.equal(event(seq)?.data.playerId, player);
    assert.equal((event(seq)?.data as { claim: string }).claim, claim);
}
const length = 7.25;
if (process.argv.includes('--prepare')) {
    const pcm = ff('-i', parent + '.mp4', '-t', String(length), '-ar', '12000', '-ac', '1', '-f', 's16le', '-');
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    const levels = Array.from({ length: 87 }, (_, i) => {
        const block = samples.slice(i * 1000, i * 1000 + 1000);
        return Math.min(1, Math.sqrt(block.reduce((sum, x) => sum + x * x, 0) / 1000) / 3900);
    });
    mkdirSync(root + 'policy-slot', { recursive: true });
    writeFileSync(root + 'policy-slot/levels.json', JSON.stringify(levels));
    process.exit(0);
}
const labelled = process.argv.includes('--insert');
const id = labelled ? 'two-seats-cards' : 'two-seats-slot';
const folder = root + (labelled ? 'policy-insert/' : 'policy-finish/');
const frames = Array.from({ length: 87 }, (_, i) => hash(folder + String(i).padStart(4, '0') + '.jpg'));
const output = editionPath(id);
const { events, line } = orbitSubtitles();
events[events.indexOf('PlayResY: 540')] = 'PlayResY: 604';
line(
    0,
    length,
    'Title',
    (labelled ? 'GAME A    /    ' : '') + 'SECRET HITLER    /    GPT-6 LUNA   vs   CLAUDE OPUS 5.5',
);
const note = (a: number, b: number, text: string) => line(a, b, 'Title', '{\\an5\\pos(480,503)}' + text);
note(0, 2.55, 'GPT-2’S ACCOUNT    /    DISCARD ONE, PASS TWO');
note(2.55, 4.12, 'THE ONLY BLUE CARD IS GONE');
note(4.12, length, 'CLAUDE-1 REPORTS TWO REDS    /    NO CHOICE LEFT');
const captions: [number, number, string, string][] = [
    [0, 361, 'GPT-2', 'I drew FFL,'],
    [2.1, 361, 'GPT-2', 'discarded the Liberal,'],
    [3.91, 367, 'Claude-1', 'you drew a Liberal and THREW IT AWAY?'],
    [5.86, 367, 'Claude-1', 'Nobody bins blue.'],
];
for (const [i, [at, seq, player, text]] of captions.entries()) {
    const cue = event(seq);
    assert.equal(cue?.type, 'player.spoke');
    assert.equal(cue?.data.playerId, player);
    assert(cue?.data.text?.includes(text));
    line(at, captions[i + 1]?.[0] ?? length, 'Line', player + '    /    ' + text);
}
writeFileSync(output + '.ass', events.join('\n') + '\n');
const graph =
    "[1:v]scale=960:400,pad=960:604:0:62:0x0f141d,fps=24[slot];[0:v][slot]overlay=enable='lt(n,174)',ass=" +
    output +
    '.ass[v]';
ff(
    '-i',
    parent + '.mp4',
    '-framerate',
    '12',
    '-i',
    folder + '%04d.jpg',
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
    '-crf',
    '16',
    '-preset',
    'veryfast',
    '-movflags',
    '+faststart',
    output + '.mp4',
);
const audio = (file: string) => ff('-i', file + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
assert(audio(output).equals(audio(parent)));
const opening = {
    parent: report.sha256,
    length,
    frames,
    captions,
    events: [360, 361, 366, 367],
    mode: 'Reconstruction of reported cards. Display is for the audience. Staged movements.',
};
writeFileSync(output + '.json', JSON.stringify({ ...edit, opening }, null, 2));
registerEdition(id);
ff(
    '-i',
    parent + '.mp4',
    '-i',
    output + '.mp4',
    '-filter_complex',
    '[0:v][1:v]hstack=inputs=2[pair]',
    '-map',
    '[pair]',
    '-map',
    '0:a',
    '-t',
    '9',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-c:a',
    'aac',
    folder + 'comparison.mp4',
);
