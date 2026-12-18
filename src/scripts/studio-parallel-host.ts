import { registerPreview } from './studio-previews.ts';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { parallelEdit, reactionTrials } from './studio-parallels.ts';

const root = 'exports/studio/';
const trial = reactionTrials().find((t) => t.id === 'parallel-a8587bae-cut');
assert(trial);
const film = parallelEdit(trial.pair, true);
const folder = root + 'parallel-host/';
const takes = JSON.parse(readFileSync(folder + 'takes.json', 'utf8')).takes;
const script = JSON.parse(readFileSync('studio/parallel-host.json', 'utf8'));
const evidence = film.sources.map((source, index) => {
    const match = JSON.parse(readFileSync('data/games/' + source + '.json', 'utf8'));
    const events = match.events.filter((e: { visibility: { scope: string } }) => e.visibility.scope === 'public');
    const tally = events.find((e: { seq: number }) => e.seq === [262, 134][index]);
    const reveal = events.find((e: { seq: number }) => e.seq === [267, 140][index]);
    assert.equal(tally.type, 'vote.tallied');
    assert.equal(tally.data.outcome, 'Claude-2 dies');
    assert.equal(reveal.type, 'player.revealed');
    assert.equal(reveal.data.playerId, 'Claude-2');
    assert.equal(reveal.data.role, 'Werewolf');
    if (!index) assert.equal(reveal.data.detail, 'dealt Drunk');
    return { source, tally: tally.seq, reveal: reveal.seq };
});
const last = film.timeline.at(-1)!;
const result = last.t + last.duration;
for (const [name, index] of [
    ['result', 0],
    ['twist', 2],
] as const) {
    const take = takes[index];
    assert.equal(take.text, script.lines[index][1]);
    const delay = Math.round(1000 * (result + 0.23));
    const duration = Math.max(21, delay / 1000 + take.duration + 0.65);
    const output = root + 'archive/parallel-a8587bae-' + name + '-mix';
    const label = (text: string, y: number, size: number, start: number, color = 'white') =>
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
        text +
        "':fontsize=" +
        size +
        ':fontcolor=' +
        color +
        ':x=(w-tw)/2:y=' +
        y +
        ":enable='gte(t," +
        start +
        ")'";
    const video = [
        'tpad=stop_mode=clone:stop_duration=4',
        label('HOST COMMENTARY', 322, 19, result + 0.04, '0xffbd54'),
    ];
    if (index === 2) {
        video.push(
            "drawbox=x=0:y=345:w=960:h=152:color=0x080e20:t=fill:enable='gte(t," + result + ")'",
            label('Both tables caught a wolf.', 353, 36, result),
            label('GAME A       DRUNK   >   WEREWOLF', 412, 36, result + 2, '0xffbd54'),
        );
    }
    ff(
        '-i',
        root + trial.asset + '.mp4',
        '-i',
        folder + take.file,
        '-vf',
        video.join(','),
        '-filter_complex',
        '[1:a]aresample=44100,adelay=' +
            delay +
            ',volume=1.25,apad[host];[0:a]apad[base];[base][host]amix=inputs=2:duration=shortest:dropout_transition=0,volume=2,alimiter=limit=0.93,apad[out]',
        '-map',
        '0:v',
        '-map',
        '[out]',
        '-t',
        String(duration),
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-c:a',
        'aac',
        output + '.mp4',
    );
    ff('-i', output + '.mp4', '-f', 'null', '-');
    writeFileSync(
        output + '.json',
        JSON.stringify({ base: trial.asset, evidence, addedCommentary: take, delay, duration }, null, 2),
    );
    console.log(name, duration);
}

for (const version of ['result', 'twist']) registerPreview('parallel-a8587bae-' + version + '-mix');
