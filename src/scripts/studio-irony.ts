import { registerCuts } from './studio-register-cuts.ts';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';

const archive = 'exports/studio/archive/';
const early = process.argv.includes('--early');
const output = archive + (early ? 'wolf-known' : 'wolf-secret');
const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));
const inputs = ['blind-swap', 'high-listener-cut'];
const source = read(archive + inputs[0]).source;
assert.equal(source, read(archive + inputs[1]).source);
const game = read('data/games/' + source);
const audience = game.events.filter((event: {visibility: {scope:string}}) => event.visibility.scope === 'public');
const evidence = [95,111,143,224,233,257,262,265,266,267,273];
for (const seq of evidence) assert(audience.some((event: {seq:number}) => event.seq === seq));
const reveal = audience.find((event: {seq:number}) => event.seq === 267);
assert.equal(reveal.data.playerId, 'Claude-2');
assert.equal(reveal.data.role, 'Werewolf');

const cuts = [
    { input: 0, start: 0, end: 9.34, hold: 1.45 },
    { input: 1, start: 15.16, end: 22.18, hold: 0 },
    { input: 1, start: 0, end: 13.01, hold: 0 },
    { input: 1, start: 22.19, end: 36.11, hold: 0 },
];
// Each independent trim begins at the first frame on or after its boundary.
const frameAt = (seconds: number) => Math.ceil(seconds * 24);
const clock = cuts.reduce((sum, cut) =>
    sum + frameAt(cut.end) - frameAt(cut.start) + Math.round(cut.hold * 24), 0) / 24;
writeFileSync(output + '.json', JSON.stringify({
    source, evidence, inputs, cuts, clock, early, oddsAudio: {input:0, start:9.39, end:17.35, tempo:1.134}, audienceReveal: early ? 8.7 : null,
    hypothesis: 'A viewer who knows the wolf can enjoy watching the unwitting accusation backfire.',
    mode: 'Chronological public excerpts, synthetic voices, added host and staged reactions. Remaining discussion omitted.',
}, null, 2));

function heading(text: string, y: number, size: number) {
    return "drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='" + text +
        "':fontsize=" + size + ':fontcolor=white:x=(w-text_w)/2:y=' + y;
}
const graph = cuts.flatMap(({input,start,end,hold}, index) => {
    const picture = ['trim=' + start + ':' + end, 'setpts=PTS-STARTPTS'];
    if (hold) {
        picture.push('tpad=stop_mode=clone:stop_duration=' + hold,
            "drawbox=x=0:y=320:w=960:h=184:color=0x081425:t=fill:enable=gte(t\\,9.34)",
            heading('Claude-2 cannot see the new card', 393, 32) + ':enable=gte(t\\,9.34)');
        if (early) picture.push(
            'drawbox=x=398:y=146:w=164:h=150:color=0xa02521:t=fill:enable=gte(t\\,8.7)',
            heading('WOLF', 184, 41) + ':enable=gte(t\\,8.7)',
            heading('VIEWERS ONLY', 248, 17) + ':enable=gte(t\\,8.7)');
    }
    if (index === 1) picture.push('drawbox=x=0:y=0:w=960:h=50:color=0x09121e:t=fill',
        heading('CLAUDE-2     /     THE ODDS', 12, 23));
    const duration = end - start;
    // Restore the complete delivery of event 143 from the earlier voice export.
    const sound = index === 1
        ? '[0:a]atrim=9.39:17.35,asetpts=PTS-STARTPTS,aresample=48000,atempo=1.134,'
        : '[' + input + ':a]atrim=' + start + ':' + end + ',asetpts=PTS-STARTPTS,aresample=48000,';
    return [
        '[' + input + ':v]' + picture.join(',') + '[v' + index + ']',
        sound +
            'afade=t=in:d=0.006,afade=t=out:st=' + (duration - 0.01) + ':d=0.01' +
            (hold ? ',apad=pad_len=' + Math.round(48000 * hold) : '') + '[a' + index + ']',
    ];
});
graph.push('[v0][a0][v1][a1][v2][a2][v3][a3]concat=n=4:v=1:a=1[v][a]');
ff(...inputs.flatMap(name => ['-i', archive + name + '.mp4']), '-filter_complex', graph.join(';'),
    '-map','[v]','-map','[a]','-threads','3','-preset','veryfast','-crf','17','-movflags','+faststart',output + '.mp4');

if (early) {
    assert.equal(read(archive + 'wolf-secret').early, false);
    registerCuts(source, evidence, 10, clock, {
        'wolf-secret': 'Does the surprise justify keeping the new card hidden?',
        'wolf-known': 'Is the accusation funnier when we know the card?',
    });
}
