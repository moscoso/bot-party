import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = 'exports/studio/';
const folder = root+'wolf-deal-clean/';
const { seats, frames: baseline } = JSON.parse(readFileSync(root+'wolf-table-v2/frames.json','utf8'));
const fps = 12;
const landings = [5.42,5.78,6.14,6.5,6.86,7.62,7.92,8.22];
const smooth = (value:number) => {
    const t = Math.min(1,Math.max(0,value));
    return t*t*(3-2*t);
};
function direct(index:number) {
    const time = index/fps;
    const frame = baseline[Math.floor(index/2)];
    const deal = landings.map((landing,i) => {
        const progress = smooth((time-landing+.48)/.48);
        const arc = Math.sin(Math.PI*progress);
        const x = i<5 ? seats[i].x : (i-6)*.55;
        const y = i<5 ? -1.02 : -1.74;
        const z = i===5 || i===7 ? 0 : .04;
        return {position:[x*progress,-5.7+(y+5.7)*progress,z+.36*arc+.12*(1-progress)],
            rotation:[.14*arc,.2*arc*Math.sign(x),(.55-i*.13)*arc]};
    });
    const actors = frame.actors.map((pose:Record<string,number>,i:number) => {
        const track = smooth((time-landings[i]+.38)/.36)-smooth((time-landings[i]-.28)/.5);
        const watch = smooth((time-7.2)/.54)-smooth((time-9.6)/.65);
        return {...pose,nod:.33*track+.15*watch,shock:.4*track,slump:0,
            pride:.17+.34*Math.sin(time+i)**2,look:(2-i)*.45*watch,
            yaw:(2-i)*(.07+.16*watch),lift:.19*track,lean:track+.25*watch};
    });
    const crane = smooth((time-4.5)/3.6)-smooth((time-9.2)/2.5);
    return {index,time,deal,actors,swaps:[0,0],eye:[0,-9.9+.9*smooth(time/4)+1.15*crane,2.96+2.8*crane],
        aim:[0,-.25-.54*crane,.85-.42*crane]};
}
const frames = Array.from({length:142},(_,index)=>direct(index));
const lock = root+'worker.lock';
if (existsSync(root+'STOP')) throw Error('Studio stopped');
writeFileSync(lock,String(process.pid),{flag:'wx'});
try {
    mkdirSync(folder,{recursive:true});
    writeFileSync(folder+'frames.json',JSON.stringify({seats,frames,landings,fps}));
    const log = openSync(folder+'blender.log','a');
    try {
        execFileSync('C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b','--factory-startup','-t','4','--python-exit-code','1','-P','studio/wolf-table.py','--',folder],
            {timeout:360000,windowsHide:true,stdio:['ignore',log,log]});
    } finally { closeSync(log); }
} finally { unlinkSync(lock); }
