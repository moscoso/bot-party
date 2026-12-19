import assert from 'node:assert/strict';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const baseline = 'wolf-host-2211-reprise';
const film = JSON.parse(readFileSync(root+'archive/'+baseline+'.json','utf8'));
const coverage = process.argv.includes('--coverage');
const folder = root+(coverage ? 'wolf-coverage/' : 'wolf-challenge/');
const fps = 12;
const shots = [
    {event:111, start:43.5, end:53.875, listener:'GPT-3', beat:'You hold the Drunk card now'},
    {event:192, start:114.75, end:122.25, listener:'Claude-2', beat:'Everybody vote Claude-2'},
];
const seats: {name:string;x:number}[] = film.seats;
const pcm = ff('-i',root+'archive/'+baseline+'.mp4','-ac','1','-ar','8000','-f','s16le','-');
function speech(t:number) {
    let total = 0;
    for (let i=Math.floor(t*8000);i<Math.floor(t*8000)+600;i++) total+=Math.abs(pcm.readInt16LE(i*2));
    return Math.min(1,total/960000);
}
function direct(shot:typeof shots[number],index:number) {
    const t = shot.start+index/fps;
    const first = shot.event===111;
    function rise(at:number,length=.3) {
        const u = Math.max(0,Math.min(1,(t-at)/length));
        return u*u*(3-2*u);
    }
    const pulse = (at:number,width:number) => Math.exp(-(((t-at)/width)**2));
    const target = first ? 2 : 1;
    const recoil = first ? pulse(45.25,.31) : pulse(117.56,.34);
    const glance = first ? rise(47.83,.22)-rise(49.41) : rise(116.24)-rise(117.32);
    const appeal = first ? rise(50.3,.46)-rise(52.51,.62) : rise(119.16)-rise(120.67);
    const deflate = first ? rise(52.52,.62) : rise(120.73,.63);
    const actors = seats.map((seat,i) => {
        const active = i===3;
        const listening = i===target;
        const direction = active ? -1 : Math.sign(3-i);
        const blink = pulse((first ? 46.32 : 118.04)+i*.21,.085);
        const idle = {active,voice:0,turn:0,look:direction,yaw:direction*.27,nod:0,
            lean:.16,lift:0,shock:0,pride:.08,slump:0,blink};
        if (active) {
            const challenge = first ? rise(44.15)-rise(46.29) : rise(115.12)-rise(116.72);
            const stress = first ? rise(47.36)-rise(49.12) : rise(120.12)-rise(121.72);
            return {...idle,voice:speech(t),yaw:-.36-.24*stress,lean:.55+challenge+.74*stress,
                nod:.12*challenge,pride:.58-.47*stress,lift:.16*challenge,
                gesture:{side:-1,to:[.78,-.79,.83],weight:stress,roll:1.34}};
        }
        if (listening) {
            const turn = first ? rise(44.08,.21) : 1;
            const search = first ? 0 : rise(119.44,.2)-rise(120.26,.23);
            return {...idle,turn,look:turn-2*search-glance,yaw:.53*turn-.38*glance-.79*search,
                nod:.44*glance+.12*deflate,lean:.43-.82*deflate,shock:recoil+.28*appeal,
                pride:.82*(1-rise(first ? 44.96 : 117.28)),slump:.24*appeal+.98*deflate,
                blink:Math.max(blink,pulse(first ? 52.58 : 120.79,.09)),
                gesture:{side:1,to:[seat.x+.18,-.71,.61],weight:appeal,roll:1.14}};
        }
        const follow = first ? rise(44.5+i*.1) : rise(115.42+i*.13);
        const gaze = direction+(Math.sign(target-i)-direction)*follow;
        return {...idle,look:gaze,yaw:gaze*.43,shock:.38*recoil};
    });
    // Keep screen direction constant when cutting across the two claims.
    let eye = [.64,-3.75,1.64], aim = [.75,-.2,1.02];
    if (first && t>=47.67 && t<50.25) {
        eye = [.72,-3.42,2.84]; aim = [0,-.54,.72];
    } else if (first && t>=50.25) {
        eye = [1.2,-3.16+.31*rise(52.3,.8),1.53]; aim = [.12,-.1,1.08];
    } else if (!first) {
        eye = [.73,-5.16,1.67]; aim = [0,-.18,1.02];
        if (t>=117.08) {
            eye = [-.22,-3.51+.32*deflate,1.51]; aim = [-1.23,-.22,1.07];
        }
    }
    if (coverage && first && t>=47.67) {
        if (t<50.25) {
            eye = [.58,-4.17,3.05];
            aim = [0,-.54,.67];
        } else {
            eye = [1.13,-3.9+.42*deflate,1.48];
            aim = [.12,-.1,1.03];
        }
    }
    return {index,time:t,actors,swaps:[0,0],eye,aim};
}
let next = 0;
const frames = shots.flatMap(shot=>{
    const cue = film.cues.find((item:{refs:number[]})=>item.refs.includes(shot.event));
    assert(cue.role==='Claude-1' && cue.start<=shot.start && cue.end>=shot.end);
    return Array.from({length:Math.ceil((shot.end-shot.start)*fps)},(_,i)=>({...direct(shot,i),index:next++}));
});
const lock = root+'worker.lock';
if (existsSync(root+'STOP')) throw Error('Stopped');
writeFileSync(lock,String(process.pid),{flag:'wx'});
try {
    mkdirSync(folder,{recursive:true});
    if (coverage) {
        const original = root+'wolf-challenge/';
        const control = JSON.parse(readFileSync(original+'frames.json','utf8'));
        assert.deepEqual(control.seats,seats);
        for (const frame of frames) {
            if (JSON.stringify(control.frames[frame.index])!==JSON.stringify(frame)) continue;
            const file = String(frame.index).padStart(5,'0')+'.jpg';
            if (!existsSync(folder+file)) copyFileSync(original+file,folder+file);
        }
    }
    writeFileSync(folder+'frames.json',JSON.stringify({baseline,shots,frames,seats,fps}));
    const log = openSync(folder+'blender.log','a');
    try {
        execFileSync('C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b','--factory-startup','-t','4','--python-exit-code','1','-P','studio/wolf-table.py','--',folder],
            {timeout:480000,windowsHide:true,stdio:['ignore',log,log]});
    } finally { closeSync(log); }
} finally { unlinkSync(lock); }
