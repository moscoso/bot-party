import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { giftCall } from './studio-opponent-gift.ts';
import { ff } from './studio-claims.ts';
import { registerCuts } from './studio-register-cuts.ts';

const seed = Number(process.argv[2]);
const root = 'exports/studio/';
const id = 'local-' + seed + '-gift';
const baseline = root + 'archive/local-' + seed + '-story';
const output = root + 'archive/' + id;
const read = (path:string) => JSON.parse(readFileSync(path + '.json','utf8'));
const film = read(baseline);
const plan = giftCall(film.scenes);
assert(plan);
const {project,...saved} = read(root + 'local-play/' + seed + '/gift');
assert.deepEqual(plan,saved);
assert.match(project,/^retake-[a-f0-9]{16}$/);
const folder = root + project + '/';
const {takes} = read(folder + 'takes');
const graph:string[] = [];
const {gift} = plan.story;
let clock = 0;
const clips = plan.selected.map((scene,index) => {
    const duration = scene.seq < gift.seq ? 2.5 : scene.seq === gift.seq ? 6 : scene.duration;
    const from = clock;
    clock += duration;
    const length = Math.min(scene.duration,duration);
    graph.push('[0:v]trim=start=' + scene.start + ':duration=' + length +
        ',setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=' + (duration-length) + '[v'+index+']');
    graph.push('[0:a]atrim=start=' + scene.start + ':duration=' + length +
        ',asetpts=PTS-STARTPTS,apad,atrim=duration=' + duration + '[a'+index+']');
    return {seq:scene.seq,from,duration};
});
graph.push(clips.map((_,i) => '[v'+i+'][a'+i+']').join('') +
    'concat=n='+clips.length+':v=1:a=1[picture][effects]');
graph.push('[effects]volume=0.16[quiet]');
const labels = clips.filter(clip => clip.seq <= gift.seq).map((clip,i) => {
    const tied = clip.seq === gift.seq;
    const title = tied ? 'LATER     /     BLUE LEADS BY ONE' : 'RED     /     ATTEMPT '+(i+1);
    const render = (text:string,start:number,end:number) => {
        const when = ":enable='gte(t,"+start+")*lt(t,"+end+")'";
        return 'drawbox=x=0:y=421:w=960:h=87:color=0x0a1326:t=fill'+when+
            ",drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='"+text+
            "':fontsize=32:fontcolor=0xffd36c:x=(w-text_w)/2:y=443"+when;
    };
    const end = clip.from + clip.duration;
    return tied ? render(title,clip.from,clip.from+1.45)+','+
        render('TIED     /     '+gift.after.red+' EACH TO GO',clip.from+1.45,end)
        : render(title,clip.from,end);
});
graph.push('[picture]'+labels.join(',')+'[video]');
const inputs = plan.calls.flatMap((call,i) => {
    const take = takes[i];
    assert.equal(take.text,call.text);
    const speed = Math.max(1,take.duration/((plan.calls[i+1]?.at ?? clock)-call.at-0.1));
    assert(speed <= 1.3);
    graph.push('['+(i+1)+':a]aresample=44100,atempo='+speed+',adelay='+Math.round(call.at*1000)+',apad[host'+i+']');
    return ['-i',folder+take.file];
});
const count = plan.calls.length+1;
graph.push('[quiet]'+plan.calls.map((_,i)=>'[host'+i+']').join('')+
    'amix=inputs='+count+':duration=first:dropout_transition=0,volume='+count+',alimiter=limit=0.93[audio]');
ff('-i',baseline+'.mp4',...inputs,'-filter_complex',graph.join(';'),'-map','[video]','-map','[audio]',
    '-threads','3','-preset','veryfast','-crf','17','-movflags','+faststart',output+'.mp4');
const hypothesis = 'Does a rival completing the frustrating clue make the comeback easier to follow?';
writeFileSync(output+'.json',JSON.stringify({source:film.source,baseline,clock,clips,project,
    cues:plan.calls,mode:'Local Qwen self-play with scripted synthetic commentary',hypothesis},null,2));
registerCuts(film.source,clips.map(clip=>clip.seq),plan.calls.length,clock,{[id]:hypothesis});
