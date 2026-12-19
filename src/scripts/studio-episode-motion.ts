import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { featured } from './studio-featured.ts';
import { sustainedPoses } from './studio-reaction-motion.ts';

interface Dialogue {
    start: number;
    duration: number;
    refs: number[];
    role: string;
}

export function quietPassages(windows: { start: number; end: number }[], cues: Dialogue[]) {
    const passages = [];
    for (const cue of cues) {
        if (cue.role === 'Host') continue;
        for (const interval of windows) {
            const start = Math.max(interval.start, cue.start);
            const end = Math.min(interval.end, cue.start + cue.duration);
            if (end - start < 2) continue;
            passages.push({ start, end, seconds: end - start, role: cue.role, refs: cue.refs });
        }
    }
    return passages.sort((a,b) => b.seconds - a.seconds);
}

// Rank within the same episode only. A deliberate pause can be excellent acting.
export function leastMovement(changes:number[], cues:Dialogue[]) {
    const samples = 24;
    const candidates = [];
    for (const cue of cues) {
        if (cue.role==='Host') continue;
        const end = Math.min(changes.length,Math.floor((cue.start+cue.duration)*6));
        let best = Infinity;
        let start = -1;
        for (let at=Math.ceil(cue.start*6);at+samples<=end;at++) {
            const mean = changes.slice(at,at+samples).reduce((sum,value)=>sum+value,0)/samples;
            if (mean>=best) continue;
            best = mean;
            start = at/6;
        }
        if (start>=0) candidates.push({start,end:start+4,meanChange:best,role:cue.role,refs:cue.refs});
    }
    return candidates.sort((a,b)=>a.meanChange-b.meanChange);
}

interface MotionScan {
    asset: string;
    hash: string;
    key: string;
    probe: string;
    passages: ReturnType<typeof quietPassages>;
    ranked: ReturnType<typeof leastMovement>;
}

function notePath(root:string, scan:MotionScan, index:number) {
    assert.match(scan.key,/^[0-9a-f]{64}$/);
    return join(root,'acting-notes',scan.key,index+'.json');
}

// Keep a decision tied to this exact encode, transcript and ranked window.
// An edit that changes any of those inputs gets a fresh screening.
export function actingQueue(root:string, scan:MotionScan) {
    const pending = [];
    const noted = [];
    for (const [index,window] of scan.ranked.entries()) {
        const file = notePath(root,scan,index);
        const note = existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : undefined;
        if (note?.probe===scan.probe && note.key===scan.key && note.kind==='producer' &&
            JSON.stringify(note.window)===JSON.stringify(window) && note.from<=window.start && note.to>=window.end &&
            ['keep','experiment'].includes(note.verdict) && typeof note.reason==='string' && note.reason.trim()) {
            noted.push({window,verdict:String(note.verdict),reason:String(note.reason)});
        } else pending.push(window);
    }
    return {pending,noted};
}

export function recordActingNote(root:string, scan:MotionScan, event:number, from:number, to:number,
    verdict:string, reason:string) {
    assert(!existsSync(join(root,'STOP')));
    const matching = scan.ranked.filter(window=>window.refs.includes(event));
    assert.equal(matching.length,1,'Choose one unambiguous public speech event');
    const window = matching[0];
    assert(Number.isFinite(from) && from>=0 && from<=window.start && Number.isFinite(to) && to>=window.end);
    assert(['keep','experiment'].includes(verdict) && reason.trim().length>=12);
    const file = notePath(root,scan,scan.ranked.indexOf(window));
    const note = {kind:'producer',at:new Date().toISOString(),asset:scan.asset,key:scan.key,
        probe:scan.probe,window,from,to,verdict,reason};
    mkdirSync(join(root,'acting-notes',scan.key),{recursive:true});
    writeFileSync(file,JSON.stringify(note,null,2),{flag:'wx'});
}

export function episodeMotion(root: string, asset: string): MotionScan {
    assert.match(asset, /^archive\/[a-z0-9-]+$/);
    const file = join(root, asset);
    const hash = createHash('sha256').update(readFileSync(file + '.mp4')).digest('hex');
    const manifest = readFileSync(file + '.json');
    const key = createHash('sha256').update(hash).update(manifest).digest('hex');
    const directory = join(root, 'episode-motion-v2');
    const cache = join(directory, key + '.json');
    if (existsSync(cache)) return JSON.parse(readFileSync(cache, 'utf8'));
    const film = JSON.parse(manifest.toString());
    const framing = film.motionCrop==='720:400:26:98'
        ? 'crop=720:400:26:98' : 'scale=960:604,crop=900:350:30:100';
    // Ignore caption bands and most background. Normalize the table area to
    // the existing six-sample probe, including the 5 fps preview's held frames.
    const frames = execFileSync('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe', [
        '-v','error','-xerror','-threads','2','-i',file+'.mp4','-an',
        '-vf','fps=6,'+framing+',scale=165:79:flags=area,format=gray',
        '-f','rawvideo','-',
    ], {timeout:90000, windowsHide:true, maxBuffer:64*1024*1024});
    const {windows,changes} = sustainedPoses(frames,0);
    assert(Math.abs((changes.length+1)/6-film.clock)<.4);
    const result = {
        asset, hash, key, probe:'episode-motion-v2', samples:changes.length+1,
        limitation:'Low picture change during speech. Camera, background and sampling affect detection. Inspect with sound before judging acting.',
        passages:quietPassages(windows,film.cues),
        ranked:leastMovement(changes,film.cues),
    };
    mkdirSync(directory,{recursive:true});
    writeFileSync(cache,JSON.stringify(result,null,2),{flag:'wx'});
    return result;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    const root = 'exports/studio';
    const [command,id,event,from,to,verdict,...words] = process.argv.slice(2);
    if (command==='--note') {
        const scan = episodeMotion(root,'archive/'+id);
        recordActingNote(root,scan,Number(event),Number(from),Number(to),verdict,words.join(' '));
    }
    for (const asset of featured.keys()) {
        if (existsSync(join(root,'STOP'))) throw Error('Studio paused');
        const result = episodeMotion(root,asset);
        const queue = actingQueue(root,result);
        console.log(asset,queue.noted.length,'reviewed',queue.pending.length,'pending',queue.pending[0]);
    }
}
