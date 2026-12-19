import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { registerCuts } from './studio-register-cuts.ts';

const root = 'exports/studio/';
const probe = process.argv.includes('--probe');
const folder = root + (probe ? 'odds-angle-probe' : 'odds-angle');
interface Pose {
    time:number;
    theory:{eye:number[];aim:number[]};
    blue:Record<string,number>;
    claude:Record<string,number>;
}
const frames: Pose[] = JSON.parse(readFileSync(root+'encore/acting.json','utf8'));
const start = 33;
const end = 86;
const poses = frames.slice(start,end).map((frame: typeof frames[number]) => {
    const time = frame.time;
    const ease = (at:number, duration=0.28) => {
        const u = Math.max(0,Math.min(1,(time-at)/duration));
        return u*u*(3-2*u);
    };
    const blink = (at:number) => Math.max(0,1-8*Math.abs(time-at));
    const listen = ease(2.86,0.35);
    const retreat = ease(3.7,0.6);
    const glance = ease(5.1,0.16)-ease(5.85,0.28);
    const close = time >= 4.83;
    const push = ease(4.86,2.25);
    frame.theory.eye = close ? [-0.18,-2.22+0.23*push,1.48] : [-1.23,-6.98+0.54*listen,1.76];
    frame.theory.aim = close ? [-2.15,0,1.05] : [-1.02,-0.35,0.97];
    Object.assign(frame.blue,{
        look:0.12-1.12*ease(2.78,0.14),turn:0.18-0.94*listen,
        pride:0,shock:0.65*(ease(2.8)-ease(3.35)),slump:0.55*listen,
        lift:0.37*(ease(2.85)-ease(3.6)),blink:blink(3.58),
    });
    Object.assign(frame.claude,{
        pride:0.88*(1-ease(3.38)),lift:0.53*(1-ease(3.46,0.42)),
        look:1-1.4*ease(3.25,0.16)+1.34*ease(4.22,0.19)-1.54*glance,
        turn:0.86-0.36*ease(3.59)+0.62*ease(4.4)-0.24*ease(5.29)+0.29*ease(6.05),
        shock:0.86*(ease(3.36,0.13)-ease(3.88,0.32))+0.34*glance,
        lean:0.48-0.75*retreat+0.42*ease(6.05),slump:0.92*retreat-0.37*ease(6.45),
        blink:Math.max(blink(4.08),blink(5.75),blink(6.5)),
    });
    return frame;
});
mkdirSync(folder,{recursive:true});
if (!process.argv.includes('--edit')) {
    const lock = root+'worker.lock';
    if (existsSync(root+'STOP')) throw Error('Paused');
    writeFileSync(lock,String(process.pid),{flag:'wx'});
    try {
        writeFileSync(folder+'/acting.json',JSON.stringify(probe ? [poses[0],poses[11],poses[27],poses[50]] : poses));
        execFileSync('C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b','--factory-startup','-t','4','--python-exit-code','1','-P','studio/echo-stage.py','--',folder],
            {timeout:480000,windowsHide:true,maxBuffer:6000000});
    } finally { unlinkSync(lock); }
}

if (!probe) {
    const baseline = root + 'archive/homework-continuous';
    const output = root + 'archive/odds-target';
    const film = JSON.parse(readFileSync(baseline + '.json', 'utf8'));
    // Keep the existing speaker strip, subtitles and original audio throughout.
    const graph = [
        '[1:v]split=2[first][second]',
        '[first]trim=end_frame=25,crop=600:264:0:24,scale=960:380,setsar=1[wide]',
        '[second]trim=start_frame=25,setpts=PTS-STARTPTS,crop=490:200:94:40,scale=960:380,setsar=1[close]',
        '[wide][close]concat=n=2:v=1:a=0,fps=24,setpts=PTS-STARTPTS+459/24/TB[insert]',
        "[0:v][insert]overlay=eof_action=repeat:enable='between(n,459,564)'[scene]",
        "[scene]drawbox=x=0:y=380:w=960:h=36:color=0x080e20:t=fill:enable='between(n,509,564)'[strip]",
        "[strip]drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='Claude-2   /   OPUS 5.5':fontsize=20:fontcolor=0xffbf61:x=245-tw/2:y=385:enable='between(n,509,564)'[target]",
        "[target]drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='Speaking   /   Claude-1   (off screen)':fontsize=20:fontcolor=0xdfbaff:x=702-tw/2:y=385:enable='between(n,509,564)'[out]",
    ].join(';');
    ff('-i', baseline+'.mp4', '-framerate','12','-i',folder+'/%04d.jpg',
        '-filter_complex_threads','2','-filter_complex',graph,'-map','[out]','-map','0:a',
        '-c:a','copy','-threads','3','-preset','veryfast','-crf','17',output+'.mp4');
    writeFileSync(output+'.json',JSON.stringify({
        ...film, baseline, hypothesis:'A glance motivates a cut to the accused before the vote.',
        reactionInsert:{ folder, firstFrame:459, lastFrame:564, fps:12, staged:true },
    },null,2));
    ff('-ss','16.375','-i',baseline+'.mp4','-ss','16.375','-i',output+'.mp4',
        '-filter_complex','[0:v]crop=960:380:0:0[top];[1:v]crop=960:380:0:0[bottom];[top][bottom]vstack=shortest=1[out]',
        '-map','[out]','-an','-t','7.16',folder+'/target-comparison.mp4');
    const events = new Set<number>([
        ...film.cues.flatMap((cue: {eventId?: number}) => cue.eventId === undefined ? [] : [cue.eventId]),
        ...film.lines.map((line: {seq:number}) => line.seq),
        ...film.evidence,
    ]);
    registerCuts(film.source, [...events], film.cues.length + film.lines.length, film.clock, {
        'odds-target': 'Can viewers follow GPT-3’s glance to the target of the vote?',
    });
}
