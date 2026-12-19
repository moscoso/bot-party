import { readFileSync, writeFileSync } from 'node:fs';
import { scanAdvice } from './studio-advice.ts';
import { ff } from './studio-claims.ts';

const archive = 'exports/studio/archive/';
const coverage = [
    {film:'pact-choices', statement:135, ranges:[[8.56,11.82],[30.22,33.39]], title:'01     /     VOTE TOGETHER     ·     STAGED GESTURE'},
    {film:'spread-final', statement:101, ranges:[[15.4,21.15]], title:'02     /     SPREAD THE VOTES'},
    {film:'opening-retort', statement:137, ranges:[[62.49,70.29],[87.06,90.05]], title:'03     /     PICK A TARGET'},
];
const scan = scanAdvice('data/games');
const scenes = coverage.flatMap(clip => {
    const {source} = JSON.parse(readFileSync(archive + clip.film + '.json','utf8'));
    const lead = scan.rows.find(row => row.source === source)?.leads?.[0];
    return lead?.statement === clip.statement ? [{...clip,source,lead}] : [];
});
if (scenes.length < 2) throw Error('Insufficient verified coverage');
const output = archive + 'three-reversals';
writeFileSync(output + '.json', JSON.stringify({
    scenes, selector:scan.selector, mode:'Different matches, public excerpts and host speech, staged animation, synthetic voices.',
    hypothesis:'Moving directly from advice to outcome sets up a repeated joke across games.',
    omissions:'Only listed ranges retained. Producer selected coverage and order.',
},null,2));
const graph: string[] = [];
const streams: string[] = [];
for (const [index, scene] of scenes.entries()) {
    for (const [part,[start,end]] of scene.ranges.entries()) {
        const id = streams.length;
        const prefix = '[' + index;
        const title = part === 0 ?
            ",drawbox=x=0:y=0:w=960:h=50:color=0x101625:t=fill,drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='" +
            scene.title + "':fontsize=28:fontcolor=0xffd575:x=(w-text_w)/2:y=9" : '';
        const caption = scene.film === 'opening-retort' && part === 0
            ? [ "GPT-1 is playing you like a cheap kazoo.",
                "Claude, don’t let GPT-1 frame us honest folk.", "Vote GPT-1!" ]
                .map((line, i) => {
                    const window = ['lt(t,3.04)', 'between(t,3.04,6.58)', 'gt(t,6.58)'][i];
                    return ",drawbox=x=0:y=464:w=960:h=76:color=0x0c1119:t=fill:enable='" + window +
                        "',drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='" + line +
                        "':fontsize=32:fontcolor=white:x=(w-text_w)/2:y=480:enable='" + window + "'";
                }).join('')
            : '';
        graph.push(prefix + ':v]fps=24,trim=' + start + ':' + end + ',setpts=PTS-STARTPTS,scale=960:540,setsar=1' +
            title + caption + '[v' + id + ']');
        graph.push(prefix + ':a]atrim=' + start + ':' + end + ',asetpts=PTS-STARTPTS,aresample=48000,' +
            'aformat=channel_layouts=stereo,afade=t=in:d=0.008,afade=t=out:st=' +
            (end-start-0.015) + ':d=0.015[a' + id + ']');
        streams.push('[v' + id + '][a' + id + ']');
    }
}
graph.push(streams.join('') + 'concat=n=' + streams.length + ':v=1:a=1[v][a]');
ff(...scenes.flatMap(scene => ['-i',archive + scene.film + '.mp4']),'-filter_complex',graph.join(';'),
    '-map','[v]','-map','[a]','-threads','3','-preset','veryfast','-crf','17',output + '.mp4');


const planned = scenes.flatMap(scene => scene.ranges).reduce((sum,[start,end]) => sum + end - start,0);
const samples = ff('-i',output + '.mp4','-ar','8000','-ac','1','-f','s16le','-');
const frames = ff('-i',output + '.mp4','-an','-vf','scale=1:1','-pix_fmt','gray','-f','rawvideo','-');
if (Math.abs(samples.length / 16000 - planned) > 0.25 || Math.abs(frames.length / 24 - planned) > 0.25)
    throw Error('Unexpected reel duration. Verify trims and frame-rate conversion.');
