import assert from 'node:assert/strict';
import { ballotActing } from './studio-ballot-acting.ts';
import { challengePose } from './studio-challenge-pose.ts';
import { coverClaimShot, twoClaims } from './studio-two-claims.ts';
import { execFileSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { cameraRanges, holdCamera, shareLongReactions, restoreSpeaker } from './studio-shot-holds.ts';
import { ff } from './studio-claims.ts';

interface Word {text:string;startMs:number;endMs:number}
interface Cue {start:number;end:number;role:string;words:Word[];file:string;duration:number}
interface Seat {x:number;name:string}
const root = 'exports/studio/';
const split = process.argv.includes('--split');
const film = JSON.parse(readFileSync(root+(split?'split-table/':'overalls/')+'film.json','utf8'));
const seats:Seat[] = film.seats;
const cues:Cue[] = film.cues;
const fps = split ? 5 : 6;
const probe = process.argv.includes('--probe');
const shared = split || process.argv.includes('--shared');
const held = shared || process.argv.includes('--hold');
const coverage = split && !probe && process.argv.includes('--coverage');
const acting = coverage && process.argv.includes('--acting');
const challenge = process.argv.includes('--challenge');
if (challenge) assert(!probe && (split ? acting : shared));
const challengeFolder = split ? 'split-challenge/' : 'overalls-challenge/';
const claims = process.argv.includes('--claims');
const witnesses = process.argv.includes('--witnesses');
if (witnesses) assert(claims);
if (claims) assert(challenge && !split);
const continuous = witnesses && process.argv.includes('--continuous');
function stageDirectory() {
    if (continuous) return 'overalls-continuous/';
    if (witnesses) return 'overalls-witnesses/';
    if (claims) return 'overalls-claims/';
    if (challenge) return challengeFolder;
    if (acting) return 'split-acting/';
    if (coverage) return 'split-coverage/';
    if (split) return probe ? 'split-probe/' : 'split-stage/';
    if (probe) return 'overalls-probe/';
    if (shared) return 'overalls-shared/';
    return held ? 'overalls-held/' : 'overalls-stage/';
}
const folder = root+stageDirectory();
const votes = Object.fromEntries(seats.map(seat=>{
    const choice = seats.find(s=>s.name===film.votes[seat.name]);
    assert(choice);
    return [seat.name,choice] as const;
}));
const audio = cues.map(cue=>ff('-i',cue.file,'-ac','1','-ar','8000','-f','s16le','-'));
function level(pcm:Buffer,t:number) {
    let sum = 0;
    const start = Math.floor(t*8000);
    for (let i=start;i<start+800 && i*2+1<pcm.length;i++) sum+=Math.abs(pcm.readInt16LE(i*2));
    return Math.min(1,sum/1100000);
}
// Use the recorded word boundaries, including turns without an explicit addressee.
const mentions = cues.map(cue=>cue.words.flatMap(word=>{
    const name = word.text.replace(/[’']s/g,'').replace(/[^a-zA-Z0-9-]/g,'');
    const seat = seats.findIndex(s=>s.name===name && name!==cue.role);
    return seat<0 ? [] : [{seat,at:word.startMs/1000}];
}));
function direct(index:number) {
    const time = index/fps;
    const line = cues.findIndex(c=>time<c.end);
    const cue = cues[line];
    const t = time-cue.start;
    const speaker = seats.findIndex(s=>s.name===cue.role);
    const mention = mentions[line].filter(m=>m.at<=t).at(-1);
    const target = mention?.seat ?? (split && speaker===1 ? 0 : speaker===2 ? 1 : 2);
    const since = t-(mention?.at ?? -10);
    const voting = time>=cues[16].start-1.45 && line<=16;
    const replay = !split && (line===17 || line===18);
    const ease = (at:number,length=.36)=>{
        const u = Math.min(1,Math.max(0,(time-at)/length));
        return u*u*(3-2*u);
    };
    const pulse = (at:number,width=.26)=>Math.exp(-(((time-at)/width)**2));
    const raise = ease(cues[16].start-.86,.54);
    const reverse = mention && since<2.3 && since>.12 && t>1.1;
    const collision = split ? line===6 && t<7 : line===7 && t>4.8 && t<12.8;
    const wide = voting || line<4 || line===19 || (speaker>=0 && t>cue.duration-.5);
    const paired = collision || (speaker>=0 && Math.abs(speaker-target)===1 && (reverse || t<4));
    const focus = reverse ? target : speaker;
    const center = split && !wide && (line===17 || line===18) ? .81 :
        split && collision ? -1.62 : wide || collision ? 0 : paired ? (seats[speaker].x+seats[target].x)/2 : seats[focus]?.x ?? 0;
    const distance = wide ? 8.35 : paired ? 5.48 : 4.97;
    const actors = seats.map((seat,i)=>{
        const active = i===speaker && !voting;
        const listening = i===target && speaker>=0;
        const lookAt = voting ? seats.indexOf(votes[seat.name]) : active ? target :
            (since>.28 && since<2 && !listening ? target : speaker);
        const direction = lookAt<0 ? Math.sign(-seat.x) : Math.sign(lookAt-i);
        const voice = active ? level(audio[line],t) : 0;
        const beat = listening ? pulse(time-since+.54,.31) : 0;
        const caught = split ? (voting && i<2 || line===19 && i===1) :
            i===2 && ((line===7 && t>5) || voting || line===19);
        const sinking = caught ? ease(line===7 ? cue.start+5.65 : cues[16].start+.33,.72) : 0;
        const stressed = active && cue.words.some(w=>/[?!]$/.test(w.text) && Math.abs(t-w.endMs/1000)<.37);
        const pride = active ? .56+.33*voice : line===19 && i!==(split?1:2) ? .97 : .16;
        const accent = active ? .65*pulse(cue.start+.8)+.55*pulse(cue.end-1.1) : 0;
        const flick = listening ? Math.max(0,1-since*2) : 0;
        const yaw = direction*(.32+.16*beat)+.055*(center-seat.x);
        return {active,voice,look:direction*(.8+.18*Math.sin(time*2+i)),turn:direction*.48,yaw,
            lean:active ? .48+voice*.5+accent : -.48*sinking+.17*Math.cos(time*1.9+i),
            pride:pride*(1-sinking),slump:sinking,shock:Math.min(1,beat+.28*flick+(stressed?.4:0)),
            blink:line===2 ? 1 : Math.pow(Math.max(0,Math.cos(time*1.49+i*2.12)),58),
            lift:active ? .07+accent+.23*voice : .23*beat,
            nod:active ? .1*Math.sin(time*5)*voice : .19*beat,
            height:.12+.43*raise-.22*sinking,pitch:1.54-1.7*raise,tilt:.03*Math.sin(i+time)+.14*sinking,
            ...(active && direction!==0 ? {gesture:{side:direction,to:[seat.x+direction*.66,-.78,.83],
                weight:Math.min(1,accent+.84*pulse(time-since-.24,.51)),roll:1.22}} : {})};
    });
    const exchange = split ? 0 : ease(cues[18].start+.27,1.95);
    const cards = seats.map((seat,i)=>{
        const move = i===0 || i===2;
        const arc = Math.sin(Math.PI*exchange);
        const deal = ease(.38+i*.49,.54);
        const destination = move ? seats[2-i].x : seat.x;
        return {position:[seat.x*deal+(destination-seat.x)*exchange,-1.02-4*(1-deal),
            .04+(i===0 ? .56*arc : 0)+.36*Math.sin(Math.PI*deal)],
            face:(replay || line===19) && move ? (i===0 ? 'wolf' : 'robber') : ''};
    });
    const frame = {index,time,actors,swaps:[0,0],voting,cards,
        hat:pulse(cues[7].start+6.4,.45)+pulse(cues[8].start+.39,.29),
        eye:replay ? [-.81,-2.42,5.33] : [center*.85,-distance+.13*Math.sin(time*.81),wide?2.8:1.84],
        aim:replay ? [-.81,-1,0] : [center,-.24,wide?.88:1.13]};
    return frame;
}
const samples = split ? [3,6,7,11,16,17,19].map(line=>cues[line].start+2) : [3,25,71,86,232.7,239,244,250];
const original = probe ? samples.map(t=>direct(Math.round(t*fps))) :
    Array.from({length:Math.ceil(film.clock*fps)},(_,i)=>direct(i));
const heldFrames = held && !probe ? holdCamera(original,fps*1.2).map(frame=>{
    if (frame.time<cues[2].start || frame.time>=cues[3].start) return frame;
    return {...frame,eye:[0,-4.6,6.85],aim:[0,-.9,0]};
}) : original;
const composed = shared ? shareLongReactions(heldFrames,fps,index=>{
    const cue = cues.find(cue=>cue.end>index/fps);
    return seats.find(seat=>seat.name===cue?.role)?.x;
}, seats[1].x-seats[0].x) : heldFrames;
const correction = coverage ? restoreSpeaker(composed,fps,seats.map(s=>s.x),cues.flatMap(cue=>{
    const seat = seats.find(s=>s.name===cue.role);
    return seat ? [{start:cue.start,end:cue.end,x:seat.x}] : [];
})) : undefined;
const previous = correction?.frames ?? composed;
const start = cues[17].start;
const performance = acting ? previous.map(frame => {
    if (frame.time < start) return frame;
    const actors = ballotActing(frame.actors,frame.time-start,cues[18].start-start,cues[19].start-start);
    return {...frame,actors};
}) : previous;
const frames = performance.slice();
if (challenge) {
    const cue = cues[split ? 9 : 13];
    const word = cue.words.find(token=>split ? token.text==='you' : token.text.startsWith('challenged'));
    assert(word);
    const speaker = seats.findIndex(seat=>seat.name===cue.role);
    const listener = split ? 1 : 2;
    const at = cue.start+word.startMs/1000;
    for (const frame of performance) {
        const actors = challengePose(frame.actors,speaker,listener,frame.time-at);
        if (actors!==frame.actors) frames[frame.index] = {...frame,actors};
    }
}
if (correction) console.log(correction.repairs);
const challenged = frames.slice();
if (claims) {
    const cue = cues[11];
    assert.equal(cue.role,'Claude');
    const pose = twoClaims(cue.words,seats[1].x);
    for (const frame of challenged) {
        const movement = pose(frame.time-cue.start);
        if (!movement) continue;
        const actors = frame.actors.slice();
        actors[1] = {...actors[1],...movement};
        frames[frame.index] = {...frame,actors};
        if (witnesses) {
            // Keep the actual claimants at opposite ends in view.
            frames[frame.index] = {...frame,actors,eye:[0,-8.35,2.8],aim:[0,-.24,.88]};
        }
    }
}
const cutaway = frames.slice();
if (continuous) {
    const corrected = coverClaimShot(challenged,cutaway);
    corrected.forEach((frame,index)=>{frames[index]=frame;});
}
console.log({shots:cameraRanges(frames).length,changed:frames.filter((f,i)=>f!==original[i]).length});
const config = JSON.stringify({set:split?'court':'farm',seats,votes,fps,frames,mentions});
const lock = root+'worker.lock';
if (existsSync(root+'STOP')) throw Error('Paused');
writeFileSync(lock,String(process.pid),{flag:'wx'});
try {
    mkdirSync(folder,{recursive:true});
    const manifest = folder+'frames.json';
    if (existsSync(manifest) && readFileSync(manifest,'utf8')!==config) throw Error('Use a fresh frame folder');
    if (coverage || (held && !split)) {
        function priorStage():[string,typeof frames] {
            if (continuous) return ['overalls-witnesses/',cutaway];
            if (claims) return [challengeFolder,challenged];
            if (challenge) return [split?'split-acting/':'overalls-shared/',performance];
            if (acting) return ['split-coverage/',previous];
            if (coverage) return ['split-stage/',composed];
            if (shared) return ['overalls-held/',heldFrames];
            return ['overalls-stage/',original];
        }
        const [directory,baseline] = priorStage();
        const control = root+directory;
        const savedFrames = JSON.parse(readFileSync(control+'frames.json','utf8')).frames;
        // Compare what Blender actually receives, including JSON normalization of negative zero.
        assert.equal(savedFrames.length,original.length);
        baseline.forEach((frame,index)=>assert.deepEqual(savedFrames[index],JSON.parse(JSON.stringify(frame))));
        for (const frame of frames) {
            if (frame!==baseline[frame.index]) continue;
            const name = String(frame.index).padStart(5,'0')+'.jpg';
            if (!existsSync(folder+name)) copyFileSync(control+name,folder+name);
        }
    }
    writeFileSync(manifest,config);
    const log = openSync(folder+'blender.log','a');
    try {
        execFileSync('C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b','--factory-startup','-t','4','--python-exit-code','1','-P','studio/wolf-table.py','--',folder],
            {timeout:2400000,windowsHide:true,stdio:['ignore',log,log]});
    } finally { closeSync(log); }
} finally { unlinkSync(lock); }
