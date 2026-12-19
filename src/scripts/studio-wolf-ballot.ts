import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';

const root = 'exports/studio/';
const read = (file:string) => JSON.parse(readFileSync(file+'.json','utf8'));
const film = read(root+'archive/wolf-table-stakes');
const game = read('data/games/'+film.source);
const seats: {name:string;x:number}[] = film.seats;
const votes: Record<string,{name:string;x:number}> = {};
for (const event of game.events) {
    if (event.type !== 'vote.cast' || event.visibility.scope !== 'public') continue;
    const {voterId,choice} = event.data;
    const target = seats.find(seat=>seat.name===choice);
    assert(target && !votes[voterId] && film.ballots[voterId]===choice);
    votes[voterId] = target;
}
assert(seats.every(seat=>votes[seat.name]));
const folder = root+'wolf-ballot-hidden/';
const start = 155.125;
const fps = 12;
function ease(t:number) {
    const u = Math.max(0,Math.min(1,t));
    return u*u*(3-2*u);
}
function direct(index:number) {
    const time = index/fps;
    const raise = ease((time-.76)/.49);
    const settle = ease((time-1.25)/.32);
    const actors = seats.map((seat,i) => {
        const lost = seat.name==='Claude-2';
        const focus = Math.sign(votes[seat.name].x-seat.x);
        const glance = ease((time-1.38-i*.085)/.25);
        const recoil = Math.exp(-(((time-2.09)/.32)**2));
        const realization = lost ? ease((time-2.14)/.65) : 0;
        const look = lost ? 1-2*ease((time-1.63)/.2)+1.4*ease((time-2.35)/.24) : focus;
        return {
            active:false, voice:0, turn:look*glance, look:look*glance,
            yaw:.39*look*glance-seat.x*.068, lift:0,
            shock:lost ? recoil : .25*glance, slump:.92*realization,
            pride:lost ? .86*(1-glance) : .24+.42*settle,
            lean:.36*raise-.64*realization,
            blink:Math.pow(Math.max(0,Math.cos(time*1.78+i*2.4)),70),
            height:.12+.51*raise-.08*settle-.22*realization+.022*Math.cos(time*4+i)*settle,
            pitch:1.54*(1-raise)-.16*raise,
            tilt:.035*Math.sin(i*2+time*1.7)*raise+.14*realization,
        };
    });
    return {index,time,actors,swaps:[0,0],eye:[0,-9.25+.45*settle,2.62],aim:[0,-.25,.85]};
}
const frames = Array.from({length:Math.ceil((film.cues[16].start-start)*fps)},(_,i)=>direct(i));
const lock = root+'worker.lock';
if (existsSync(root+'STOP')) throw Error('Studio stopped');
writeFileSync(lock,String(process.pid),{flag:'wx'});
try {
    mkdirSync(folder,{recursive:true});
    writeFileSync(folder+'frames.json',JSON.stringify({seats,votes,start,frames,fps}));
    const log = openSync(folder+'blender.log','a');
    try {
        execFileSync('C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b','--factory-startup','-t','4','--python-exit-code','1','-P','studio/wolf-table.py','--',folder],
            {timeout:360000,windowsHide:true,stdio:['ignore',log,log]});
    } finally { closeSync(log); }
} finally { unlinkSync(lock); }
