import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync, copyFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const voices = root+'retake-7b9a70ff89c3fe0b/';
const probe = process.argv.includes('--probe');
const pickup = process.argv.includes('--pickup');
const folder = root+(probe ? 'wolf-table-test/' : pickup ? 'wolf-table-v2/' : 'wolf-table-v1/');
mkdirSync(folder,{recursive:true});
const seats = [
    {name:'GPT-2',x:-3,color:[.01,.56,.35],scale:[.91,1,1.05]},
    {name:'Claude-2',x:-1.5,color:[.99,.25,.025],scale:[1,1,1]},
    {name:'GPT-3',x:0,color:[.025,.26,.96],scale:[.9,1,1.07]},
    {name:'Claude-1',x:1.5,color:[.43,.09,.8],scale:[1.05,1,.92]},
    {name:'GPT-1',x:3,color:[.81,.08,.2],scale:[.94,1,.96]},
];
interface Take { role:string; file:string; duration:number; text:string }
const takes:Take[] = JSON.parse(readFileSync(voices+'takes.json','utf8')).takes;
const episode = JSON.parse(readFileSync(voices+'episode.json','utf8'));
let clock = 0;
const cues = takes.map((take,index) => {
    assert.equal(take.text,episode.cues[index].text);
    const start = clock;
    clock += take.duration + (index === 15 ? 1.6 : .45);
    const speaker = seats.findIndex(seat => seat.name === take.role);
    return {...take,start,end:clock,speaker,refs:episode.cues[index].refs};
});
assert.equal(cues.length,20);
const fps = 6;
const audio = takes.map(take => ff('-i',voices+take.file,'-ac','1','-ar','6000','-f','s16le','-'));
function level(index:number, seconds:number) {
    const pcm = audio[index];
    let sum = 0;
    const start = Math.floor(seconds*6000);
    for (let n=start; n<start+750 && n*2+1<pcm.length; n++) sum += Math.abs(pcm.readInt16LE(n*2));
    return Math.min(1,sum/1200000);
}
// Seats addressed by each public speech. Hold the reverse shot until the listener reacts.
const targets = [2,2,1,3,0,3,1,2,2,2,1,1,1,1,1,3,1,2,1,1];
function direct(index:number) {
    const time = index/fps;
    const line = cues.findIndex(cue => time < cue.end);
    const cue = cues[line];
    const elapsed = time-cue.start;
    const target = targets[line];
    const speaker = cue.speaker;
    const reverse = speaker >= 0 && elapsed > 3 && elapsed%7 > 4.6;
    const wide = line === 0 || (pickup && line === 1) || line === 4 || line === 16 || (line === 15 && elapsed>cue.duration);
    const focus = seats[speaker < 0 || reverse ? target : speaker].x;
    const distance = wide ? 9.2 : (speaker < 0 && line < 16 ? 7 : 4.55) - .18*Math.sin(elapsed*.65);
    const center = wide ? 0 : focus*.88;
    const actors = seats.map((seat,i) => {
        const active = i === speaker;
        const challenged = i === target;
        const voice = active ? level(line,elapsed) : 0;
        const direction = Math.sign((active || speaker < 0 ? target : speaker)-i);
        const react = challenged ? Math.exp(-Math.pow((elapsed%7-4.98)/.39,2)) : 0;
        const worried = i === 1 && line >= 13 && line !== 15;
        const emphasis = Math.max(0,Math.sin(elapsed*2.4+i));
        const pose = {active,voice,turn:direction*.33,look:direction*(.78+.22*Math.cos(time*4+i)),
            yaw:direction*(.29+.08*Math.sin(time*2+i))+(center-seat.x)*.095,
            lean:active ? .6+voice*.65 : .23*Math.cos(time*1.8+i),
            lift:active ? .09+.53*emphasis*voice : line===16 ? .56 : .18*react,
            pride:active ? .45+.45*voice : line===19 && i!==1 ? .94 : .12,
            shock:react,slump:worried ? .85 : challenged ? .3 : 0,
            blink:line===2 ? 1 : Math.pow(Math.max(0,Math.cos(time*1.68+i*3.7)),80)};
        // The accused pair exchange looks on “high-fiving”. Staged reaction
        // only. Their hands stay apart so the accusation remains a claim.
        if (pickup && line===15 && (i===3 || i===4) && elapsed>11.4 && elapsed<14.35) {
            const delay = i===3 ? .42 : 0;
            const glance = Math.max(0,Math.min(1,(elapsed-11.55-delay)*3,(14.25-elapsed)*3));
            const side = i===3 ? 1 : -1;
            pose.yaw += side*.54*glance;
            pose.look += (side-pose.look)*glance;
            pose.shock = Math.max(pose.shock,glance*.84);
            pose.lift = glance*(i===3 ? .32 : .16);
            pose.pride *= 1-glance;
        }
        return pose;
    });
    function swap(start:number) {
        const progress = Math.min(1,Math.max(0,(time-start)/1.65));
        return progress*progress*(3-2*progress);
    }
    const swaps = [swap(cues[17].start+1.64),swap(cues[18].start+1.1)];
    const replay = line===17 || line===18 || (line===19 && elapsed<1.2);
    return {index,time,actors,swaps,eye:replay ? [-.74,-3.1,4.6] : [center*.77,-distance,wide ? 2.96 : 1.95],
        aim:replay ? [-.74,-1.22,0] : [center,-.25,wide ? .85 : 1.04]};
}
const frames = probe ? [0,Math.ceil((cues[5].start+2)*fps),Math.ceil((cues[13].start+5)*fps)].map(direct)
    : Array.from({length:Math.ceil(clock*fps)},(_,index)=>direct(index));
writeFileSync(folder+'frames.json',JSON.stringify({seats,frames}));
writeFileSync(folder+'timeline.json',JSON.stringify({seats,clock,fps,cues,targets,source:episode.source},null,2));
console.log(clock,frames.map(frame=>frame.index).slice(0,3));
const lock = root+'worker.lock';
if (existsSync(root+'STOP')) throw Error('Paused');
writeFileSync(lock,String(process.pid),{flag:'wx'});
try {
    if (pickup) {
        const original = JSON.parse(readFileSync(root+'wolf-table-v1/frames.json','utf8'));
        assert.deepEqual(original.seats,seats);
        for (const frame of frames) {
            if (JSON.stringify(frame) !== JSON.stringify(original.frames[frame.index])) continue;
            const file = String(frame.index).padStart(5,'0')+'.jpg';
            if (!existsSync(folder+file)) copyFileSync(root+'wolf-table-v1/'+file,folder+file);
        }
    }
    const log = openSync(folder+'blender.log','a');
    try {
        execFileSync('C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b','--factory-startup','-t','4','--python-exit-code','1','-P','studio/wolf-table.py','--',folder],
            {timeout:5400000,windowsHide:true,stdio:['ignore',log,log]});
    } finally { closeSync(log); }
} finally { unlinkSync(lock); }
