import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';

const source = '755f8b71-fde4-4660-adf4-943248fe228d';
const game = JSON.parse(readFileSync('data/games/' + source + '.json','utf8'));
interface PublicEvent {
    seq:number;
    type:string;
    visibility:{scope:string};
    data:{playerId:string; text:string; delivery:string; role:string};
}
const events:PublicEvent[] = game.events.filter((event:PublicEvent) => event.visibility.scope === 'public');
const turns = events.filter(event => event.type === 'player.spoke');
assert.deepEqual(turns.map(turn => turn.seq),[80,95,111,127,143,160,176,192,208,224]);
assert.equal(events.find(event => event.seq === 267)?.data.role,'Werewolf');
const cues: Array<{role:string;text:string;direction:string;refs:number[]}> = [];
function host(text:string, ...refs:number[]) {
    cues.push({role:'Host',text,refs,direction:'Brisk, playful sports commentary.'});
}
host('Two Claudes. Three GPTs. One night to catch a werewolf.',20,73);
host('Five players get one card each. Three more go in the middle. Two of those eight cards are wolves.',20,265,266,267,268,269,271);
host('At night, cards can move. You could wake up a wolf and have no idea.',21,36,49,56,71);
host('The village wins if they vote out a wolf. If both wolves stayed in the middle, nobody should die.',73,236);
host('Two rounds to talk. Then everybody votes at once.',73);
for (const turn of turns) {
    if (turn.seq === 160) host('Last round. One detail matters. You still take your night action even if somebody stole your card.',36,56,143);
    cues.push({role:turn.data.playerId,text:turn.data.text,direction:turn.data.delivery || 'Conversational.',
        refs:[turn.seq]});
}
host('Votes locked. Four for Claude Two. One for Claude One.',236,262);
host('Claude Two started as the Drunk. The Robber took that card and left the Robber card behind.',267,269);
host('Then Claude Two swapped that card for one in the middle, without looking.',267,269,271);
host('Werewolf! The village wins. Claude Two did the math that got them caught.',143,192,262,267);
const script = {
    seed:75581,
    voices:{
        Host:['ryan','Clear American broadcaster.'],
        'Claude-1':['aiden','Measured, precise and skeptical.'],
        'Claude-2':['serena','Quick, confident and witty.'],
        'GPT-1':['eric','Low, dry and restrained.'],
        'GPT-2':['vivian','Calm, direct and observant.'],
        'GPT-3':['dylan','Young and energetic, slightly defensive.'],
    },
    lines:cues.map(cue => [cue.role,cue.text,0.35,cue.direction]),
};
const root = 'exports/studio/';
const project = 'retake-' + createHash('sha256').update(JSON.stringify(script)).digest('hex').slice(0,16);
const folder = root + project + '/';
mkdirSync(folder,{recursive:true});
writeFileSync(folder+'script.json',JSON.stringify(script,null,2));
writeFileSync(folder+'episode.json',JSON.stringify({source,project,cues,
    models:game.seats.map(({name,model}:{name:string;model:string})=>({name,model})),
    mode:'Full public discussion, scripted host, synthetic voices and staged 3D acting',
    omissions:'Night calls summarized. Silent reactions, system notices and individual ballots condensed.'},null,2));
console.log(folder);
if (process.argv.includes('--voice') && !existsSync(folder+'takes.json')) {
    const lock = root+'worker.lock';
    if (existsSync(root+'STOP')) throw Error('Studio stopped');
    writeFileSync(lock,String(process.pid),{flag:'wx'});
    try {
        execFileSync('tts-server/.venv/Scripts/python.exe',['-u','studio/perform.py',project],{
            env:{...process.env,BOT_PARTY_WORKER_PID:String(process.pid)},stdio:'inherit',
            timeout:900000,windowsHide:true,
        });
    } finally { unlinkSync(lock); }
}
