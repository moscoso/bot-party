import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';

const root = 'exports/studio/';
const source = '93535607-2226-497a-b468-5d8397b54e7f';
const game = JSON.parse(readFileSync('data/games/'+source+'.json','utf8'));
interface Reveal {
    word:string; team:string; color:string; outcome:string;
    remaining:{red:number;blue:number};
}
interface Event {
    seq:number; type:string; visibility:{scope:string};
    data:Reveal & {text:string;playerId:string;cells:{text:string;color?:string}[];winner:string};
}
const events:Event[] = game.events.filter((event:Event)=>event.visibility.scope==='public');
const eventAt = (seq:number)=>events.find(event=>event.seq===seq)!;
const board = eventAt(14).data.cells.map(cell=>cell.text);
assert.equal(new Set(board).size,25);
const closing = eventAt(351).data.cells.filter(cell=>cell.color==='blue' &&
    !events.some(event=>event.type==='codenames.reveal' && event.data.word===cell.text));
assert.deepEqual(closing.map(cell=>cell.text),['RING']);
assert.equal(eventAt(356).data.winner,'red');
const script = {
    seed:44652,voices:{Host:['ryan','Warm sports commentator, brisk, conversational, clear.']},
    lines:[
        'Two teams. One word for a clue. The number tells your partner how many words to find.',
        'Clear your color first to win. A miss ends your turn. One hidden word loses the whole game.',
        'Blue needs all three right now. One miss gives Red a shot at the win.',
        'Round! A miss. And now Red needs just one.',
        'Eight for eight. Red wins! Blue went for Round. The last blue word was Ring.',
    ].map(text=>['Host',text,.3,'Call a close match.']),
};
const project = 'retake-'+createHash('sha256').update(JSON.stringify(script)).digest('hex').slice(0,16);
const folder = root+project+'/';
const lock = root+'worker.lock';
if (existsSync(root+'STOP')) throw Error('Paused');
console.log(project);
if (!existsSync(folder+'takes.json')) {
    writeFileSync(lock,String(process.pid),{flag:'wx'});
    try {
        mkdirSync(folder,{recursive:true});
        writeFileSync(folder+'script.json',JSON.stringify(script,null,2));
        execFileSync('tts-server/.venv/Scripts/python.exe',['-u','studio/perform.py',project],{
            env:{...process.env,BOT_PARTY_WORKER_PID:String(process.pid)},stdio:'inherit',
            timeout:480000,windowsHide:true});
    } finally { unlinkSync(lock); }
}
const takes = JSON.parse(readFileSync(folder+'takes.json','utf8')).takes;
const voices = readdirSync('data/voice').filter(n=>n.endsWith('.json')).map(n=>
    JSON.parse(readFileSync('data/voice/'+n,'utf8')));
export interface WordCue {
    role:string; text:string; refs:number[]; file:string; start:number; end:number; duration:number;
    round:number; clue:string; team:string; reveal?:Reveal; show?:number;
}
const cues:WordCue[] = [];
let clock = 0;
let round = 0;
let team = '';
let clue = '';
function host(index:number,refs:number[]) {
    const take = takes[index];
    assert.equal(take.text,script.lines[index][1]);
    const start = clock;
    clock += take.duration+.32;
    cues.push({role:'Host',text:take.text,refs,file:folder+take.file,start,end:clock,
        duration:take.duration,round,team,clue});
}
host(0,[14,24]);
host(1,[14,119,351,356]);
for (const event of events.filter(event=>event.type==='player.spoke')) {
    const {seq,data} = event;
    if (seq===295) host(2,[278,286]);
    const recording = voices.find(v=>v.text===data.text && existsSync('data/voice/'+v.id+'.mp3'));
    assert(recording);
    const role = data.playerId;
    const giving = role==='Claude' || role==='GPT-1';
    if (giving) {
        round++;
        clue = data.text;
        team = role==='Claude'?'blue':'red';
    }
    const next = eventAt(seq+1);
    const reveal = next?.type==='codenames.reveal' ? next.data : undefined;
    if (reveal) assert.equal(team,reveal.team);
    const start = clock;
    const duration = recording.durationMs/1000;
    const show = reveal ? start+duration+.14 : undefined;
    clock += duration+(giving?1.02:reveal?(reveal.outcome==='correct'?1.05:1.54):.55);
    cues.push({role,text:data.text,file:'data/voice/'+recording.id+'.mp3',start,end:clock,
        duration,round,team,clue,reveal,show,refs:reveal?[seq,seq+1]:[seq]});
    if (seq===320) host(3,[321]);
}
host(4,[321,345,351,356]);
assert.equal(round,10);
assert.equal(cues.length,40);
assert.deepEqual(cues.flatMap(c=>c.reveal?[c.refs[1]]:[]),
    events.filter(e=>e.type==='codenames.reveal').map(e=>e.seq));
const seats = ['Claude','GPT-2','Gemini','GPT-1'].map((name,i)=>({
    name,model:game.seats.find((s:{name:string})=>s.name===name).model,x:(i-1.5)*1.62,
    color:[[.06,.25,.98],[.02,.62,.82],[.92,.08,.29],[.98,.18,.025]][i],
    scale:[[1,1,1],[.91,1,1.03],[.97,1,.96],[1.03,1,.92]][i],
}));
mkdirSync(root+'word-match',{recursive:true});
writeFileSync(root+'word-match/film.json',JSON.stringify({source,project,seats,board,cues,clock,fps:5,
    mode:'Recorded public play, cached synthetic voices, added host, original 3D staging',
    omissions:'System announcements summarized. Reactions staged. All speeches, passes and guesses retained.'},null,2));
console.log(clock);
