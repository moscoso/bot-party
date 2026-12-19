import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { findAddress, type AddressEvent, type AddressCue } from './studio-address.ts';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const baseline = 'wolf-listeners-final';
const folder = root+'wolf-address/';
const film = JSON.parse(readFileSync(root+'archive/'+baseline+'.json','utf8'));
const seats:{name:string;x:number}[] = film.seats;
const cast = seats.map(seat=>seat.name);
const events:AddressEvent[] = JSON.parse(readFileSync('data/games/'+film.source+'.json','utf8')).events;
const pcm = ff('-i',root+'archive/'+baseline+'.mp4','-ac','1','-ar','8000','-f','s16le','-');
const fps = 12;
const selector = createHash('sha256').update(readFileSync('src/scripts/studio-address.ts')).digest('hex');
const results = events.filter(e=>e.visibility?.scope==='public' && e.type==='player.spoke').map(event=>{
    const cue = film.cues.find((line:AddressCue)=>line.refs.includes(event.seq));
    const hit = cue && findAddress(event,cue,cast,pcm);
    return {seq:event.seq,hit:hit ?? null};
});
const shots = results.flatMap(row=>row.hit ? [row.hit] : []);
type Shot = NonNullable<ReturnType<typeof findAddress>>;
function stage(shot:Shot,index:number) {
    const time = shot.start+index/fps;
    const elapsed = time-shot.onset;
    const speaker = cast.indexOf(shot.speaker);
    const listener = cast.indexOf(shot.listener);
    const near = Math.abs(speaker-listener)===1;
    const side = Math.sign(speaker-listener);
    const focus = seats[listener].x;
    function ease(at:number,length=.3) {
        const u = Math.min(1,Math.max(0,(elapsed-at)/length));
        return u*u*(3-2*u);
    }
    const turn = ease(.12);
    const answer = ease(shot.end-shot.onset-.92,.55);
    let energy = 0;
    for (let i=Math.floor(time*8000);i<Math.floor(time*8000)+640;i++) energy+=Math.abs(pcm.readInt16LE(i*2));
    const actors = seats.map((seat,i)=>{
        const active = i===speaker;
        const target = i===listener;
        const tracking = active ? 1 : ease(.26+.07*Math.abs(i-listener));
        const gaze = target ? side*turn : Math.sign(speaker-i)*(1-tracking)+Math.sign(listener-i)*tracking;
        const voice = active ? Math.min(1,energy/970000) : 0;
        const blink = Math.exp(-(((elapsed-.57-.09*i)/.088)**2));
        return {active,voice,blink,turn:gaze*.44,look:target ? side*ease(.01,.09) : gaze,
            yaw:gaze*(near ? .46 : .52),nod:target ? .11*(1-turn)-.14*answer : 0,
            shock:target ? .78*(turn-ease(.57,.42)) : 0,slump:target ? .15*(1-turn) : 0,
            lean:target ? -.34*turn+1.26*answer : .57*voice,pride:target ? .72*answer : .19,
            lift:active ? .25*voice : 0,
            ...(target ? {gesture:{side,to:[seat.x+side*.29,-.72,.77],weight:answer,roll:1.25}} : {})};
    });
    const middle = near ? (focus+seats[speaker].x)/2 : focus;
    return {time,actors,swaps:[0,0],eye:[middle+side*.55,-4.3+.29*answer,1.55],aim:[middle,-.15,1.02]};
}
const frames = shots.flatMap((shot:Shot)=>Array.from({length:Math.ceil((shot.end-shot.start)*fps)},
    (_,i)=>stage(shot,i))).map((frame,index)=>({...frame,index}));
mkdirSync(folder,{recursive:true});
writeFileSync(folder+'selection.json',JSON.stringify({baseline,selector,results},null,2));
if (!frames.length) throw Error('No qualifying named question');
const config = JSON.stringify({baseline,shots,frames,seats,fps});
const manifest = folder+'frames.json';
if (existsSync(manifest) && readFileSync(manifest,'utf8')!==config) throw Error('Use a fresh frame folder');
const lock = root+'worker.lock';
if (existsSync(root+'STOP')) throw Error('Stopped');
writeFileSync(lock,String(process.pid),{flag:'wx'});
try {
    writeFileSync(manifest,config);
    const log = openSync(folder+'blender.log','a');
    try {
        execFileSync('C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b','--factory-startup','-t','4','--python-exit-code','1','-P','studio/wolf-table.py','--',folder],
            {timeout:360000,windowsHide:true,stdio:['ignore',log,log]});
    } finally { closeSync(log); }
} finally { unlinkSync(lock); }
