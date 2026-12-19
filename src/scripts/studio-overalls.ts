import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';

const root = 'exports/studio/';
const split = process.argv.includes('--split');
const source = split ? '41f6cde4-acc9-4134-ab14-4b1ad542711f' : '99a292c9-3a24-4520-8f8d-a72661a726e6';
const game = JSON.parse(readFileSync('data/games/'+source+'.json','utf8'));
interface PublicEvent {
    seq:number; type:string; visibility:{scope:string};
    data:{playerId:string;text:string;voterId:string;choice:string;role:string;detail?:string;reason?:string};
}
const events:PublicEvent[] = game.events.filter((e:PublicEvent)=>e.visibility.scope==='public');
const speeches = events.filter(e=>e.type==='player.spoke');
const votes = Object.fromEntries(events.filter(e=>e.type==='vote.cast').map(e=>[e.data.voterId,e.data.choice]));
const reveal = events.filter(e=>e.type==='player.revealed').map(e=>e.data);
assert.equal(speeches.length,12);
if (split) {
    assert.deepEqual(votes,{'GPT-1':'Claude-1','Claude-1':'GPT-1','Claude-2':'GPT-1','GPT-2':'Claude-1'});
    assert.deepEqual(reveal.map(player=>player.role),['Seer','Werewolf','Villager','Insomniac']);
    assert.equal(events.find(e=>e.seq===211)?.data.reason,'Two Seers, one liar. Covering the side nobody else is covering.');
} else {
    assert.equal(Object.values(votes).filter(name=>name==='Gemini').length,3);
    assert(reveal.some(e=>e.playerId==='GPT-1' && e.role==='Robber' && e.detail==='dealt Werewolf'));
    assert(reveal.some(e=>e.playerId==='Gemini' && e.role==='Werewolf' && e.detail==='dealt Robber'));
}
const host = split ? [
    ['One Seer. Two players who swear they are the Seer. Each says the other is a wolf.',[10,73,79]],
    ['The Seer gets to check a card at night. A wolf can just make up what they saw.',[10,73,79]],
    ['Other players can secretly swap cards. Your final card decides your team.',[10,73,85]],
    ['Three rounds. One vote. Kill a wolf and the village wins. Tie for the most votes with at least two each, and both players die.',[10,135,213,223]],
    ['Two votes each. Both Seers go down. Remember who said, don’t split?', [135,209,210,211,212,213]],
    ['Claude Two went against G P T Two. Here’s Claude Two’s reason, straight from the ballot.',[211,212]],
    ['Two Seers, one liar. Covering the side nobody else is covering.',[211]],
    ['Claude One was the wolf. The village wins. The price of that insurance? The real Seer.',[213,216,217,223]],
] as const : [
    ['Four AIs. One Villager card. Remember that.',[17,90,191,192,193,194,196]],
    ['Two of these seven cards are wolves. Three cards stay in the middle.',[17,18,191,193,196]],
    ['Tonight the Robber can trade cards with someone. Your final card decides your team.',[39,191,193]],
    ['Three rounds to talk. Then vote out a wolf to win. If both wolves are in the middle, nobody should die.',[60,167]],
    ['Three votes for Gemini. One for GPT One. Now watch the cards.',[184,185,186,187,188]],
    ['GPT One started as a wolf. Gemini was the real Robber.',[191,193]],
    ['Gemini robbed GPT One. They traded teams before either of them spoke.',[191,193,196]],
    ['Gemini got caught lying about the wrong card. And GPT One just won for the village!', [188,191,192,193,194,198]],
] as const;
const script = {seed:99291,voices:{Host:['ryan','Clear and conversational American sports presenter.']},
    lines:host.map(([text],i)=>['Host',text,.32,i<4 ? 'Brisk and curious.' : 'Relish the twist.'])};
const project = 'retake-'+createHash('sha256').update(JSON.stringify(script)).digest('hex').slice(0,16);
const folder = root+project+'/';
const lock = root+'worker.lock';
console.log(project);
if (existsSync(root+'STOP')) throw Error('Paused');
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
const turns = speeches.map(({seq,data},index)=>{
    const recording = voices.find(v=>v.text===data.text && existsSync('data/voice/'+v.id+'.mp3'));
    assert(recording?.words?.length);
    return {role:data.playerId,refs:[seq],text:data.text,round:1+Math.floor(index/4),
        file:'data/voice/'+recording.id+'.mp3',duration:recording.durationMs/1000,words:recording.words};
});
const narration = host.map(([text,refs],i)=>{
    assert.equal(takes[i].text,text);
    return {role:'Host',refs,text,round:0,file:folder+takes[i].file,duration:takes[i].duration,words:[]};
});
let clock = 0;
const cues = [...narration.slice(0,4),...turns,...narration.slice(4)].map((cue,i)=>{
    const start = clock;
    clock += cue.duration+(i===15 ? 1.55 : .38);
    return {...cue,start,end:clock};
});
const seats = game.seats.map(({name,model}:{name:string;model:string},index:number)=>({
    name,model,x:(index-1.5)*1.62,color:[[.02,.36,.88],[.99,.24,.03],[.55,.08,.91],[.02,.62,.42]][index],
    scale:[[.94,1,.96],[1,1,1],[.91,1,1.06],[1.04,1,.91]][index],
}));
const output = root+(split?'split-table/':'overalls/');
mkdirSync(output,{recursive:true});
writeFileSync(output+'film.json',JSON.stringify({source,project,seats,cues,votes,reveal,clock,
    mode:'Full public discussion with cached synthetic speech, scripted host and staged animation',
    omissions:split?'Night summarized. Only Claude-2 ballot explanation read aloud. Reactions staged.':
        'Night calls summarized. Individual reactions staged. Vote explanations omitted.'},null,2));
console.log(clock);
