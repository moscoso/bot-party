import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { editionPath, registerEdition } from './studio-register-edits.ts';
import type { DuelGame } from './studio-duel-search.ts';

const root = 'exports/studio/';
const folder = root + 'verdict-pan/';
mkdirSync(folder, { recursive: true });
const parent = root + 'match/two-seats-cards';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const edit = read(parent + '.json');
const report = read(root + 'cycles/two-seats-cards/report.json');
assert.equal(hash(parent + '.mp4'), report.sha256);
assert.equal(hash(parent + '.json'), report.editHash);
const game: DuelGame = read('data/games/' + edit.inputs[0].game + '.json');
const cues = [
    {
        seq: 367,
        player: 'Claude-1',
        text: "You're my number one suspect, period.",
        id: '116b4d71b1a9ede7473138ac',
        offset: 10.86,
        duration: 2.98,
        start: 0,
    },
    {
        seq: 372,
        player: 'GPT-1',
        text: 'That’s a fast verdict.',
        id: '09a0f6f3ebe6693e0124ae91',
        offset: 0,
        duration: 1.68,
        start: 3.08,
    },
];
const rate = 48000;
const pcm = Buffer.alloc(rate * 2 * 5);
for (const cue of cues) {
    const event = game.events.find((e) => e.seq === cue.seq && e.visibility.scope === 'public');
    assert.equal(event?.data.playerId, cue.player);
    assert(event?.data.text?.endsWith(cue.text));
    const file = 'data/voice/' + cue.id;
    assert.equal(read(file + '.json').text, event.data.text);
    const clip = ff(
        '-ss',
        String(cue.offset),
        '-i',
        file + '.mp3',
        '-t',
        String(cue.duration),
        '-af',
        'afade=t=in:d=0.012,afade=t=out:st=' + (cue.duration - 0.012) + ':d=0.012',
        '-ac',
        '1',
        '-ar',
        '48000',
        '-f',
        's16le',
        '-',
    );
    clip.copy(pcm, Math.round(cue.start * rate) * 2);
}
writeFileSync(folder + 'speech.pcm', pcm);
const levels = Array.from({ length: 60 }, (_, i) => {
    let power = 0;
    for (let j = 0; j < 4000; j++) power += pcm.readInt16LE((i * 4000 + j) * 2) ** 2;
    return Math.min(1, Math.sqrt(power / 4000) / 3600);
});
writeFileSync(folder + 'levels.json', JSON.stringify(levels));
if (process.argv.includes('--prepare')) process.exit(0);

const cut = 7.25;
const frames = Array.from({ length: 60 }, (_, i) => hash(folder + String(i).padStart(4, '0') + '.jpg'));
for (const full of process.argv.includes('--short') ? [false] : [true, false]) {
    const id = full ? 'two-seats-verdict' : 'two-seats-witness';
    const stem = editionPath(id);
    const skip = full ? 0 : 3;
    const duration = 5 - skip;
    const { line, events } = orbitSubtitles();
    events[events.indexOf('PlayResY: 540')] = 'PlayResY: 604';
    line(0, duration, 'Title', 'GAME A    /    CLAUDE-1 ACCUSES GPT-2');
    const selected = cues.slice(full ? 0 : 1).map((c) => ({ ...c, start: c.start - skip }));
    for (const [i, cue] of selected.entries()) {
        const end = selected[i + 1]?.start ?? duration;
        line(
            cue.start,
            end,
            'Title',
            '{\\an5\\pos(480,504)}' + (cue.seq === 367 ? 'CLAUDE-1    /    TO GPT-2' : 'GPT-1    /    TO CLAUDE-1'),
        );
        line(cue.start, end, 'Line', cue.text);
    }
    writeFileSync(stem + '.ass', events.join('\n') + '\n');
    const graph = [
        '[0:v]trim=end_frame=174,setpts=PTS-STARTPTS[v0]',
        '[0:a]atrim=end=7.25,asetpts=N/SR/TB[a0]',
        '[1:v]fps=24,trim=start_frame=' +
            skip * 24 +
            ',setpts=PTS-STARTPTS,scale=960:400,setsar=1,format=yuv420p,pad=960:604:0:62:0x0f141d,ass=' +
            stem +
            '.ass[v1]',
        '[2:a]atrim=start=' + skip + ',asetpts=N/SR/TB[a1]',
        '[0:v]trim=start_frame=174,setpts=PTS-STARTPTS[v2]',
        '[0:a]atrim=start=7.25,asetpts=N/SR/TB[a2]',
        '[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[v][a]',
    ].join(';');
    ff(
        '-i',
        parent + '.mp4',
        '-framerate',
        '12',
        '-i',
        folder + '%04d.jpg',
        '-f',
        's16le',
        '-ar',
        '48000',
        '-ac',
        '1',
        '-i',
        folder + 'speech.pcm',
        '-filter_complex',
        graph,
        '-map',
        '[v]',
        '-map',
        '[a]',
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
        stem + '.mp4',
    );
    const timeline = edit.timeline.map((entry: { t: number; refs: number[] }, i: number) =>
        i ? { ...entry, t: entry.t + duration } : { ...entry, refs: [361, 367, 372, 386] },
    );
    const bridge = {
        parent: report.sha256,
        cut,
        duration,
        frames: frames.slice(skip * 12),
        selected,
        mode: 'Additional chronological public excerpts with recorded voices. Editorial camera and gestures.',
    };
    const revised = {
        ...edit,
        timeline,
        clock: edit.clock + duration,
        bridge,
        repair: { ...edit.repair, t: edit.repair.t + duration },
        loyalty: { ...edit.loyalty, claim: edit.loyalty.claim + duration, reveal: edit.loyalty.reveal + duration },
        decision: {
            ...edit.decision,
            from: edit.decision.from + duration,
            end: edit.decision.end + duration,
            reactionStart: edit.decision.reactionStart + duration,
            captions: edit.decision.captions.map(([time, text]: [number, string]) => [time + duration, text]),
        },
        insert: { ...edit.insert, t: edit.insert.t + duration },
    };
    writeFileSync(stem + '.json', JSON.stringify(revised, null, 2));
    registerEdition(id);
}
