import { execFileSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import type { WordCue } from './studio-word-match.ts';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const contact = process.argv.includes('--contact');
const folder = root+(contact?'word-contact/':'word-stage/');
const film = JSON.parse(readFileSync(root+'word-match/film.json','utf8'));
const seats:{name:string;x:number}[] = film.seats;
const cues:WordCue[] = film.cues;
const fps:number = film.fps;
const audio = cues.map(cue=>ff('-i',cue.file,'-ac','1','-ar','8000','-f','s16le','-'));
function level(buffer:Buffer,time:number) {
    let sum = 0;
    const start = Math.floor(time*8000);
    for (let i=start;i<Math.min(buffer.length/2,start+920);i++) sum+=Math.abs(buffer.readInt16LE(i*2));
    return Math.min(1,sum/2100000);
}
function direct(index:number) {
    const time = index/fps;
    const line = cues.findIndex(cue=>cue.end>time);
    const cue = cues[line];
    const elapsed = time-cue.start;
    const delta = time-(cue.show??-10);
    const speaker = seats.findIndex(seat=>seat.name===cue.role);
    const wide = speaker<0 || (cue.round===9 && cue.show && delta>(contact?1.18:.53));
    const center = wide ? 0 : cue.team==='blue' ? -1.62 : 1.62;
    const ease = (at:number,duration=.38)=>{
        const t = Math.min(1,Math.max(0,(time-at)/duration));
        return t*t*(3-2*t);
    };
    const win = cues.at(-2)!.show!;
    const miss = cues.find(c=>c.reveal?.word==='ROUND')!.show!;
    const actors = seats.map((seat,i)=>{
        const active = i===speaker;
        const partner = i%2===0 ? i+1 : i-1;
        const guessing = i===1 || i===2;
        const blue = i<2;
        const involved = blue===(cue.team==='blue');
        const voice = active ? level(audio[line],elapsed) : 0;
        const press = active && guessing ? Math.exp(-((delta+.075)**2)/.027) : 0;
        const reach = active && guessing ? Math.exp(-((delta+.12)**2)/.135) : 0;
        const beat = involved && cue.reveal && (!contact || delta>=0) ?
            Math.exp(-((delta-(active?.42:.28))**2)/.083) : 0;
        const good = cue.reveal?.outcome==='correct';
        const grin = ease(win+.12+i*.07);
        const caught = ease(miss+(i===0?.1:.46))*(1-.6*ease(miss+2.7));
        const slump = blue ? Math.max(caught,.88*grin,good?0:beat*.84) : 0;
        const cheer = Math.max(good?beat:0,blue?0:grin);
        const target = involved ? partner : (blue?2:1);
        const side = Math.sign(target-i);
        const address = .5+.5*Math.sin(elapsed*2.6+i*.56);
        const facing = time>miss && blue ? .18 : .22+.36*address;
        const pose = {
            active,voice,press,reach,slump,
            turn:side*.54,yaw:side*facing,look:side*(.58+.48*address),
            pride:(active?.48:.15)+.47*cheer,
            shock:good?.18*beat:.9*beat,
            lean:active?.35+.35*voice+.8*reach:.27*address-.6*slump,
            blink:Math.pow(Math.max(0,Math.cos(time*1.43+i*1.8)),42),
            lift:.04+(active?.26*voice:0)+.54*cheer*(.72+.28*Math.sin(time*8+i)),
            nod:.21*reach+.11*Math.sin(elapsed*5)*voice+.13*cheer*Math.cos(time*6),
        };
        if (contact && cue.reveal && active && delta>-.65 && delta<.65) {
            // Hold the hand against the moving surface for a full frame even
            // when the audio hit falls between samples.
            const move = (offset:number,length:number)=>ease(cue.show!+offset,length);
            pose.reach = move(-.51,.32)-move(.13,.39);
            pose.press = move(-.21,.15)-move(.1,.16);
            pose.nod = .24*pose.reach;
        }
        if (contact && cue.refs[0]===320 && blue) {
            // Neither player knows the outcome before the buzzer. Let the
            // clue giver search the guesser's face before looking down.
            const anticipation = ease(cue.start+.25,.8)*(1-ease(miss+.2,.46));
            if (!guessing) {
                pose.lean += anticipation*.92;
                pose.yaw += anticipation*.26;
                pose.lift += .28*anticipation;
                pose.nod += .22*ease(miss+.35,.38);
            } else {
                pose.pride += .21*anticipation;
                pose.yaw -= .24*anticipation;
            }
        }
        return pose;
    });
    return {index,time,actors,eye:[center*.94,wide?-8.38:-4.85,wide?2.48:1.68],
        aim:[center,-.17,wide?.85:.91]};
}
const frames = Array.from({length:Math.ceil(film.clock*fps)},(_,i)=>direct(i));
const lock = root+'worker.lock';
if (existsSync(root+'STOP')) throw Error('Paused');
writeFileSync(lock,String(process.pid),{flag:'wx'});
try {
    mkdirSync(folder,{recursive:true});
    const manifest = folder+'frames.json';
    const config = JSON.stringify({seats,frames,fps});
    if (existsSync(manifest) && readFileSync(manifest,'utf8')!==config) throw Error('Use a new stage folder');
    writeFileSync(manifest,config);
    if (contact) {
        const baseline = root+'word-stage/';
        const original = JSON.parse(readFileSync(baseline+'frames.json','utf8')).frames;
        let copied = 0;
        for (const frame of frames) {
            if (frame.actors.some(actor=>actor.reach>.0001)) continue;
            if (JSON.stringify(frame)!==JSON.stringify(original[frame.index])) continue;
            const name = String(frame.index).padStart(5,'0')+'.jpg';
            if (!existsSync(folder+name)) copyFileSync(baseline+name,folder+name);
            copied++;
        }
        console.log({copied,render:frames.length-copied});
    }
    const log = openSync(folder+'blender.log','a');
    try {
        execFileSync('C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b','--factory-startup','-t','4','--python-exit-code','1','-P','studio/word-arena.py','--',folder],
            {timeout:1800000,windowsHide:true,stdio:['ignore',log,log]});
    } finally { closeSync(log); }
} finally { unlinkSync(lock); }
