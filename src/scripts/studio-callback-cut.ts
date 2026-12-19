import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { callbackCall } from './studio-winning-clue.ts';
import { ff } from './studio-claims.ts';

const seed = Number(process.argv[2]);
const root = 'exports/studio/';
const base = root+'archive/local-'+seed;
const read = (path:string) => JSON.parse(readFileSync(path+'.json','utf8'));
const film = read(base+'-story');
const plan = callbackCall(film.scenes);
assert(plan);
const {project,...saved} = read(root+'local-play/'+seed+'/callback');
assert.deepEqual(JSON.parse(JSON.stringify(plan)),saved);
assert.match(project,/^retake-[a-f0-9]{16}$/);
const folder = root+project+'/';
const {takes} = read(folder+'takes');
const {miss,win} = plan.story;
assert.match(win.clue,/^[A-Z]+$/);
const duration = film.clock-plan.start;
const clock = Math.ceil(Math.max(duration,plan.calls.at(-1)!.at+takes.at(-1).duration+0.6)*20)/20;
const recap = process.argv.includes('--recap');
const output = base + (recap ? '-recap' : '-callback');
const cues = plan.calls.map((call,i) => {
    const take = takes[i];
    assert.equal(call.text,take.text);
    const speed = Math.max(1,take.duration / ((plan.calls[i+1]?.at ?? clock)-call.at-0.1));
    assert(speed<=1.3);
    return {...call,file:take.file,speed};
});
const graph = [
    '[0:v]trim=start='+plan.start+',setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration='+
        (clock-duration)+',setpts=N/(20*TB)[video]',
    '[0:a]atrim=start='+plan.start+',asetpts=PTS-STARTPTS,volume=0.22,apad,atrim=duration='+clock+'[fx]',
];
if (recap) {
    const earlier = miss.start - plan.start + (miss.team === film.story.team ? 1.45 : 1);
    const final = win.start - plan.start;
    const banner = (text:string,from:number,to:number) => {
        const active = ":enable='between(t,"+from+","+to+")'";
        return ',drawbox=x=0:y=423:w=960:h=83:color=0x0a1326:t=fill'+active+
            ",drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='"+text+
            "':fontsize=31:fontcolor=0xffd36c:x=(w-text_w)/2:y=444"+active;
    };
    graph[0] = graph[0].replace('[video]',
        banner('MISSED    /    '+miss.clue+'   →   '+miss.guess,earlier,film.scenes.find((scene:{start:number}) => scene.start > miss.start).start-plan.start-0.05) +
        banner('EARLIER    /    '+miss.clue+'   →   '+miss.guess+'    ·    NO POINT',final,clock) + '[video]');
}
cues.forEach((cue,i) => graph.push('['+(i+1)+':a]aresample=44100,atempo='+cue.speed+
    ',adelay='+Math.round(cue.at*1000)+',apad[v'+i+']'));
graph.push('[fx]'+cues.map((_,i)=>'[v'+i+']').join('')+'amix=inputs='+(cues.length+1)+
    ':duration=first:dropout_transition=0,volume='+(cues.length+1)+',alimiter=limit=0.93[audio]');
writeFileSync(output+'.json',JSON.stringify({source:film.source,baseline:base+'-story',clock,cues,recap,
    start:plan.start,project,evidence:[miss.seq,win.seq],mode:'Shortened Qwen self-play with synthetic commentary',
    hypothesis:'Can the incorrect guess set up the winning clue?'},null,2));
ff('-i',base+'-story.mp4',...cues.flatMap(cue=>['-i',folder+cue.file]),'-filter_complex',graph.join(';'),
    '-map','[video]','-map','[audio]','-threads','3','-preset','veryfast','-crf','17','-movflags','+faststart',output+'.mp4');
ff('-i',output+'.mp4','-f','null','-');
console.log(clock);
