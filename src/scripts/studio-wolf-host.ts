import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';

const root = 'exports/studio/';
const baseline = 'wolf-table-ballots';
const film = JSON.parse(readFileSync(root+'archive/'+baseline+'.json','utf8'));
const lines = [1,9,16,18];
const directions = [
    'Conversational and warm, like a friend explaining a game. Speak clearly and finish every word.',
    'Crisp American sports broadcaster. Emphasize the key nouns. A brisk pace and a smile in the voice.',
];
const script = {
    seed: 75593,
    voices:{Host:['ryan','Clear American broadcaster.']},
    lines:directions.flatMap(direction => lines.map(index => {
        const cue = film.cues[index];
        assert.equal(cue.role,'Host');
        return ['Host',cue.text,0,direction];
    })),
};
const project = 'retake-'+createHash('sha256').update(JSON.stringify(script)).digest('hex').slice(0,16);
const folder = root+project+'/';
const lock = root+'worker.lock';
console.log(project);
if (existsSync(root+'STOP')) throw Error('Studio stopped');
if (!existsSync(folder+'takes.json')) {
    writeFileSync(lock,String(process.pid),{flag:'wx'});
    try {
        mkdirSync(folder,{recursive:true});
        writeFileSync(folder+'script.json',JSON.stringify(script,null,2));
        writeFileSync(folder+'trial.json',JSON.stringify({baseline,lines,directions,
            hypothesis:'Clear consonants make the card count and reconstruction understandable without captions.',
            constraints:'Same host, text, public speech, picture and timing. Two local takes per line. No paid calls.'},null,2));
        execFileSync('tts-server/.venv/Scripts/python.exe',['-u','studio/perform.py',project],
            {env:{...process.env,BOT_PARTY_WORKER_PID:String(process.pid)},stdio:'inherit',
                timeout:480000,windowsHide:true});
    } finally { unlinkSync(lock); }
}
