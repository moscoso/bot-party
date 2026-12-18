import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const fps = 6;
const pixels = 165 * 79;

// A blink or moving mouth should not hide a sustained full-body hold.
// This measures picture change, never audience enjoyment.
export function sustainedPoses(frames:Buffer,start:number){
    assert(frames.length%pixels===0);
    const windows:{start:number;end:number}[]=[];
    const changes:number[]=[];
    let held=0;
    for(let offset=pixels;offset<frames.length;offset+=pixels){
        let changed=0;
        for(let i=offset;i<offset+pixels;i++){
            if(Math.abs(frames[i]-frames[i-pixels])>=22)changed++;
        }
        const fraction=changed/pixels;
        changes.push(Number(fraction.toFixed(4)));
        if(fraction<0.055)held++;
        else{
            const end=start+(offset/pixels-1)/fps;
            if(held>=fps*2)windows.push({start:end-held/fps,end});
            held=0;
        }
    }
    const end=start+changes.length/fps;
    if(held>=fps*2)windows.push({start:end-held/fps,end});
    return {changes,windows};
}

export function inspectReaction(asset:string,hash:string){
    assert.match(asset,/^archive\/echo-[0-9a-f]{8}-(crowd|bump)$/);
    const file='exports/studio/'+asset;
    assert.equal(createHash('sha256').update(readFileSync(file+'.mp4')).digest('hex'),hash);
    const film=JSON.parse(readFileSync(file+'.json','utf8'));
    const last=film.timeline.at(-1);
    const start=last.start+Math.min(last.duration,(film.mentions?.[last.seq]??last.duration)+0.84)+0.68;
    const end=film.commentary[0].start-0.20;
    if(end<=start)return {asset,hash,probe:'reaction-motion-v1',windows:[],limitation:'No measurable close-up'};
    const frames=execFileSync('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
        ['-v','error','-xerror','-ss',String(start),'-i',file+'.mp4','-t',String(end-start),
         '-vf','crop=660:316:150:74,fps=6,scale=165:79:flags=area,format=gray','-f','rawvideo','-'],
        {timeout:30000,windowsHide:true,maxBuffer:4000000});
    assert(frames.length>=Math.floor((end-start)*fps)*pixels);
    return {asset,hash,probe:'reaction-motion-v1',start,end,fps,...sustainedPoses(frames,start),
        limitation:'Low image change over two seconds. An intentional pause may be effective. Review with sound.'};
}
