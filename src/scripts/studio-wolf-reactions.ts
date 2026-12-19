import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { registerCuts } from './studio-register-cuts.ts';

interface Shot {start:number; end:number; listener:string; event:number}
const root = 'exports/studio/';
const coverage = process.argv.includes('--coverage');
const address = process.argv.includes('--address');
const folder = root+(address ? 'wolf-address/' : coverage ? 'wolf-coverage/' : 'wolf-challenge/');
const read = (file:string) => JSON.parse(readFileSync(file+'.json','utf8'));
const {baseline,shots,frames,fps} = read(folder+'frames');
const film = read(root+'archive/'+baseline);
const id = address ? 'wolf-address-hold' : coverage ? 'wolf-listeners-final' : 'wolf-listeners-label';
const output = root+'archive/'+id;
const graph:string[] = [];
let cursor = 0;
let picture = '0:v';
graph.push('[1:v]split='+shots.length+shots.map((_:Shot,i:number)=> '[raw'+i+']').join(''));
for (const [i,shot] of (shots as Shot[]).entries()) {
    const end = cursor+Math.ceil((shot.end-shot.start)*fps);
    assert.equal(frames[cursor].time,shot.start);
    assert(existsSync(folder+String(end-1).padStart(5,'0')+'.jpg'));
    let pictureEnd = shot.end;
    if (address) {
        // The source pictures change on 6 fps boundaries before the title edit.
        // Hold the last listener pose through the outgoing source frame.
        const cue = film.cues.find((item:{refs:number[]})=>item.refs.includes(shot.event));
        const edit = film.edits.find((part:{at:number;end:number;start:number})=>
            cue.end>=part.at && cue.end<part.at+part.end-part.start);
        const offset = edit.start-edit.at;
        pictureEnd = Math.round((Math.ceil((cue.end+offset)*film.fps)/film.fps-offset)*24)/24;
    }
    const active = ":enable='gte(t,"+shot.start+")*lt(t,"+pictureEnd+")'";
    graph.push('[raw'+i+']trim=start_frame='+cursor+':end_frame='+end+
        ',setpts=PTS-STARTPTS,scale=960:440,setsar=1,fps=24,setpts=PTS-STARTPTS+'+
        shot.start+'/TB[insert'+i+']');
    graph.push('['+picture+'][insert'+i+']overlay=y=36:eof_action=repeat'+active+'[image'+i+']');
    const seat = film.seats.findIndex((item:{name:string})=>item.name===shot.listener);
    assert(seat>=0 && /^[A-Za-z0-9-]+$/.test(shot.listener));
    const color = ['67ffca','ffb252','81d9ff','d8b6ff','ff919f'][seat];
    const labelActive = ":enable='gte(t,"+shot.start+")*lt(t,"+shot.end+")'";
    graph.push('[image'+i+']drawbox=x=595:y=478:w=365:h=35:color=0x080f20:t=fill'+labelActive+
        ",drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='LISTENING    /    "+shot.listener+
        "':fontsize=18:fontcolor=0x"+color+':x=w-tw-45:y=483'+labelActive+'[named'+i+']');
    picture = 'named'+i;
    cursor = end;
}
assert.equal(cursor,frames.length);
ff('-i',root+'archive/'+baseline+'.mp4','-framerate',String(fps),'-i',folder+'%05d.jpg',
    '-filter_complex_threads','2','-filter_complex',graph.join(';'),'-map','['+picture+']','-map','0:a',
    '-c:a','copy','-threads','4','-preset','veryfast','-crf','16','-movflags','+faststart',output+'.mp4');
const hypothesis = address ? 'Can a pause before a named question motivate the listener cut?' :
    'Does the listener’s response make the accusation clearer before the next speaker replies?';
writeFileSync(output+'.json',JSON.stringify({...film,baseline,hypothesis,acting:{fps,shots,folder,prior:film.acting}},null,2));
registerCuts(film.source,read(root+'cycles/'+baseline+'/report').references,film.cues.length,
    film.clock,{[id]:hypothesis},shots.length+' staged 3D reaction sequences. Same synthetic audio and public speech.');
