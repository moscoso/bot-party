import { callbackCall } from './studio-winning-clue.ts';
import { giftCall } from './studio-opponent-gift.ts';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';

const seed = Number(process.argv[2]);
const root = 'exports/studio/';
const film = JSON.parse(readFileSync(root+'archive/local-'+seed+'-story.json','utf8'));
const gift = process.argv.includes('--gift');
const plan = gift ? giftCall(film.scenes) : callbackCall(film.scenes);
if (!plan) throw Error('No qualifying callback');
const script = {seed,voices:{Host:['ryan','Conversational American sports announcer, crisp and brisk.']},
    lines:plan.calls.map(cue => ['Host',cue.text,0,cue.direction])};
const project = 'retake-' + createHash('sha256').update(JSON.stringify(script)).digest('hex').slice(0,16);
const folder = root+project+'/';
const lock = root+'worker.lock';
if (existsSync(root+'STOP')) throw Error('Studio stopped');
writeFileSync(lock,String(process.pid),{flag:'wx'});
try {
    mkdirSync(folder,{recursive:true});
    writeFileSync(folder+'script.json',JSON.stringify(script,null,2));
    writeFileSync(root+'local-play/'+seed+(gift ? '/gift.json' : '/callback.json'),JSON.stringify({...plan,project},null,2));
    if (!existsSync(folder+'takes.json')) execFileSync('tts-server/.venv/Scripts/python.exe',
        ['-u','studio/perform.py',project],{env:{...process.env,BOT_PARTY_WORKER_PID:String(process.pid)},
            stdio:'inherit',timeout:300000,windowsHide:true});
} finally {
    unlinkSync(lock);
}
