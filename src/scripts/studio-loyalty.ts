import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { editionPath, registerEdition } from './studio-register-edits.ts';
import type { DuelGame } from './studio-duel-search.ts';

const root = 'exports/studio/';
const parent = root + 'match/two-seats-contact';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const report = read(root + 'cycles/two-seats-contact/report.json');
assert.equal(hash(parent + '.mp4'), report.sha256);
assert.equal(hash(parent + '.json'), report.editHash);
const edit = read(parent + '.json');
const game: DuelGame = read('data/games/' + edit.inputs[0].game + '.json');
const visible = game.events.filter((e) => e.visibility.scope === 'public');
const event = (seq: number) => visible.find((e) => e.seq === seq)!.data;
assert.deepEqual(event(385), {
    round: 4,
    playerId: 'GPT-2',
    office: 'investigation',
    target: 'GPT-1',
    claim: 'Liberal',
});
assert.equal(event(777).role, 'Fascist');
assert.equal(event(777).playerId, 'GPT-1');
assert.equal(event(780).role, 'Hitler');
assert.equal(event(780).playerId, 'GPT-2');
assert.deepEqual(event(785).winningTeams, ['liberal']);
for (const id of ['GPT-1', 'GPT-2']) assert.equal(game.seats.find((s) => s.id === id)?.model, 'gpt-6-luna');
if (process.argv.includes('--prepare')) {
    const pcm = ff('-i', parent + '.mp4', '-ss', '7.29', '-t', '3', '-ar', '12000', '-ac', '1', '-f', 's16le', '-');
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    const levels = Array.from({ length: 36 }, (_, i) => {
        const block = samples.slice(i * 1000, i * 1000 + 1000);
        return Math.min(1, Math.sqrt(block.reduce((sum, x) => sum + x * x, 0) / 1000) / 4600);
    });
    mkdirSync(root + 'loyalty', { recursive: true });
    writeFileSync(root + 'loyalty/levels.json', JSON.stringify(levels));
    process.exit(0);
}

const study = process.argv.includes('--study');
const folder = root + (study ? 'loyalty/' : 'loyalty-wide/');
const frames = Array.from({ length: 124 }, (_, i) => hash(folder + String(i).padStart(4, '0') + '.jpg'));
const output = study ? folder + 'study' : editionPath('two-seats-loyalty');
const { line, events } = orbitSubtitles();
events[events.indexOf('PlayResY: 540')] = 'PlayResY: 604';
const reveal = 472 / 24;
const claim = 174 / 24;
const first = String(event(386).text).split('.')[0] + '.';
assert.equal(first, 'I saw Liberal on GPT-1.');
line(claim, claim + 3, 'Title', 'GAME A    /    GPT-6 LUNA    /    LOYALTY CHECK');
line(claim, claim + 3, 'Line', 'GPT-2    /    ' + first);
line(claim, claim + 3, 'Title', '{\\an5\\pos(480,504)}PUBLIC CLAIM    /    STAGED REACTION');
line(reveal, 22.45, 'Title', 'GAME A    /    GPT-4 ELIMINATED GPT-2');
line(reveal, 22.45, 'Line', 'GPT-2 was Hitler. Liberals win!');
line(22.45, 27, 'Title', 'REMEMBER GPT-2’S CLAIM ABOUT GPT-1?');
line(22.45, 24.92, 'Line', 'And GPT-1?');
line(24.92, 27, 'Line', 'A fellow Fascist.');
line(reveal, 27, 'Title', '{\\an5\\pos(480,504)}HOST COMMENTARY    /    FINAL ROLES');
writeFileSync(output + '.ass', events.join('\n') + '\n');
// Restrict both inserts by master frame number so a card cannot linger
// into the next election. Preserve every audio packet from the original.
const graph = [
    '[1:v]scale=960:400,pad=960:604:0:62:0x0f141d,fps=24,split=2[early][late]',
    '[early]trim=end_frame=72,setpts=PTS-STARTPTS+174[claim]',
    '[late]trim=start_frame=72,setpts=PTS-STARTPTS+472[result]',
    "[0:v][claim]overlay=enable='between(n,174,245)'[a]",
    "[a][result]overlay=enable='between(n,472,647)',ass=" + output + '.ass[v]',
].join(';');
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
const audio = (path: string) => ff('-i', path + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
assert(audio(output).equals(audio(parent)));
writeFileSync(
    output + '.json',
    JSON.stringify(
        {
            ...edit,
            loyalty: {
                parent: report.sha256,
                frames,
                claim,
                reveal,
                events: [378, 385, 386, 767, 777, 780, 785],
                mode: 'Staged claim boards, public roles only at reveal. Synthetic performance.',
            },
        },
        null,
        2,
    ),
);
if (!study) registerEdition('two-seats-loyalty');
