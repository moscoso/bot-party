import { registerCuts } from './studio-register-cuts.ts';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));
const script = read('studio/race-host');
const performance = read(root + 'race-host/takes');
const paced = process.argv.includes('--paced');
const plans = [
    {seed:72615, offset:0, starts:[0.12,5.95,12.1,16.25,18.3,21.8,25.74],
        events:[[12],[14],[12,14,16],[18],[18],[17,19],[20,21]]},
    {seed:72616, offset:7, starts:[0.12,6.97,11.9,18.02,22.75,26.32,29,31.8],
        events:[[2],[2,4],[6],[6,8],[2,4,6,8,10],[11],[11,12],[6,8,12,13,14]]},
];

for (const {seed, offset, starts, events} of plans) {
    const baseline = root + 'archive/local-' + seed + '-story';
    const output = root + 'archive/local-' + seed + (paced ? '-call' : '-host');
    const film = read(baseline);
    const game = JSON.parse(readFileSync(film.source,'utf8'));
    assert.equal(game.seed,seed);
    if (paced && seed === 72616) {
        starts[0] = 0.56;
        starts[4] = 23.48;
        starts[5] = 26.61;
    }
    const tail = paced ? 1.5 : 0;
    const cues = starts.map((start,index) => {
        const take = performance.takes[offset + index];
        assert.equal(take.text,script.lines[offset + index][1]);
        assert(events[index].every(seq => game.events.some((event:{seq:number;visibility:{scope:string}}) =>
            event.seq===seq && event.visibility.scope==='public')));
        const available = (starts[index+1] ?? film.clock + tail) - start - 0.12;
        const speed = Math.max(1,take.duration / available);
        return {...take, start, speed, events:events[index]};
    });
    console.log(seed,cues.map(c => [c.start,c.duration,c.speed.toFixed(2)]));
    if (cues.some(cue => cue.speed > 1.38)) throw Error('Rewrite or reposition crowded call');
    const filters = ['[0:a]volume=0.24' + (paced ? ',apad=pad_len=66150' : '') + '[effects]'];
    if (paced) filters.push('[0:v]tpad=stop_mode=clone:stop_duration=1.5,setpts=N/(20*TB)[held]');
    cues.forEach((cue,index) => {
        const delay = Math.round(cue.start * 1000);
        filters.push('[' + (index+1) + ':a]aresample=44100,atempo=' + cue.speed +
            ',adelay=' + delay + ',apad[voice' + index + ']');
    });
    filters.push('[effects]' + cues.map((_,i) => '[voice'+i+']').join('') +
        'amix=inputs=' + (cues.length+1) + ':duration=first:dropout_transition=0,volume=' +
        (cues.length+1) + ',alimiter=limit=0.93[mix]');
    writeFileSync(output+'.json',JSON.stringify({baseline,source:film.source,cues,clock:film.clock+tail,
        model:game.model, voiceRevision:performance.revision, mode:'Local self-play with added synthetic host commentary',
        hypothesis:'A host can distinguish successful guesses from intended targets while keeping the result surprising.'},null,2));
    ff('-i',baseline+'.mp4',...cues.flatMap(cue => ['-i',root+'race-host/'+cue.file]),'-filter_complex',
        filters.join(';'),'-map',paced ? '[held]' : '0:v','-map','[mix]','-c:v',paced ? 'libx264' : 'copy','-threads','3','-preset','veryfast','-crf','17','-c:a','aac','-b:a','160k',
        '-movflags','+faststart',output+'.mp4');
    ff('-i',output+'.mp4','-f','null','-');
    if (paced) {
        const references = film.scenes.map((scene:{seq:number}) => scene.seq);
        const limitations = 'Qwen 2.5 1.5B offline self-play, one guess per turn. Host version holds final picture 1.5 seconds longer.';
        registerCuts(film.source, references, 0, film.clock,
            {['local-'+seed+'-story']: 'Can viewers infer the scoring from graphics and tones?'}, limitations);
        registerCuts(film.source, references, cues.length, film.clock + tail,
            {['local-'+seed+'-call']: 'Does synthetic commentary make the scoring twist easier to follow?'}, limitations);
    }
}
