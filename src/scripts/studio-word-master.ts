import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { registerCuts } from './studio-register-cuts.ts';
import type { WordCue } from './studio-word-match.ts';
import { auditWordMatch } from './studio-word-audit.ts';
import { findEcho } from './studio-echo.ts';
import { reprise } from './studio-word-reprise.ts';

const root = 'exports/studio/';
if (existsSync(root+'STOP')) throw Error('Paused');
const folder = root+'word-match/';
const callback = process.argv.includes('--callback');
const large = callback || process.argv.includes('--large');
const contact = large || process.argv.includes('--contact');
const broadcast = contact || process.argv.includes('--broadcast');
const film = JSON.parse(readFileSync(folder+'film.json','utf8'));
const original:WordCue[] = film.cues;
const recording = JSON.parse(readFileSync('data/games/'+film.source+'.json','utf8'));
const coverage = auditWordMatch(recording.events,film.board,original);
assert.equal(coverage.end,film.clock);
const story = callback ? findEcho(recording) : undefined;
const earlier = story?.beats.find(beat=>beat.outcome==='neutral');
const later = story?.beats.find(beat=>beat.outcome==='correct' && beat.seq>(earlier?.seq??Infinity));
if (callback) assert(earlier && later);
const edit = earlier && later ? reprise(original,earlier.seq,later.seq,film.fps) : undefined;
const cues = edit?.shifted ?? original;
const clock:number = film.clock+(edit?.duration??0);
const rate = 44100;
const mix = new Float32Array(Math.ceil(clock*rate));
const ice = 'FFD881', rose = '9894FF', ivory = 'F6F7FF', gold = '7DE5FF', muted = 'C9BFB6';
const palette:Record<string,string> = {red:rose,blue:ice,neutral:'ABADC3'};
const lines = [
    '[Script Info]','ScriptType: v4.00+','PlayResX: 1280','PlayResY: 720','WrapStyle: 2',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Title,Segoe UI,28,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1',
    '[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
];
function stamp(time:number) {
    const n = Math.round(time*100);
    return '0:'+String(Math.floor(n/6000)).padStart(2,'0')+':'+
        String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0');
}
function draw(from:number,to:number,x:number,y:number,size:number,color:string,text:string,box=false) {
    if (to<=from) return;
    assert(!/[{}\\\r\n]/.test(text));
    const format = box?'\\an7\\p1':'\\fs'+size;
    lines.push('Dialogue: '+(box?0:1)+','+stamp(from)+','+stamp(to)+',Title,,0,0,0,,{\\pos('+
        x+','+y+')\\c&H'+color+'&'+format+'}'+text);
}
function box(from:number,to:number,x:number,y:number,w:number,h:number,color:string) {
    draw(from,to,x,y,0,color,'m 0 0 l '+w+' 0 '+w+' '+h+' 0 '+h,true);
}
function tone(time:number,hz:number,gain=3000) {
    const start = Math.round(rate*time);
    for(let i=0;i<rate*.38;i++) {
        const t = i/rate;
        mix[start+i]+=gain*Math.sin(2*Math.PI*hz*t)*Math.exp(-t*13);
    }
}
function speech(cue:WordCue) {
    const pcm = ff('-i',cue.file,'-ac','1','-ar',String(rate),'-f','s16le','-');
    assert(Math.abs(pcm.length/2/rate-cue.duration)<.03);
    let square=0, peak=0;
    for (let i=0;i<pcm.length;i+=2) {
        const value = pcm.readInt16LE(i);
        square+=value*value;
        peak=Math.max(peak,Math.abs(value));
    }
    const gain = Math.min(2600/Math.sqrt(square*2/pcm.length),29000/peak);
    const start = Math.round(rate*cue.start);
    for (let i=0;i<pcm.length/2;i++) mix[start+i]+=pcm.readInt16LE(2*i)*gain;
}
const reveals = cues.filter(c=>c.reveal);
const finish = cues.at(-1)!.start;
const win = reveals.at(-1)!.show!;
const board:string[] = film.board;
draw(0,clock,1030,42,27,ivory,'TARGETS LEFT');
for (const [index,word] of board.entries()) {
    const x=793+(index%5)*96, y=141+Math.floor(index/5)*82;
    const turn = reveals.find(c=>c.reveal!.word===word);
    const at = turn?.show ?? (word==='RING'?finish+2.4:clock);
    const color = turn?.reveal?.color ?? 'blue';
    box(0,at,x,y,91,74,'3C2A24');
    const size = large ? Math.min(32,Math.floor(145/word.length)) : word.length>7?18:21;
    draw(0,at,x+46,y+36,size,ivory,word);
    box(at,clock,x,y,91,74,palette[color]);
    draw(at,clock,x+46,y+36,size,'251511',word);
    if (turn) {
        const end = Math.min(at+.85,clock);
        box(at,end,x,y,91,6,ivory);
        box(at,end,x,y+68,91,6,ivory);
    }
}
let remaining = {blue:9,red:8};
let last = 0;
function score(end:number) {
    draw(last,end,910,94,38,ice,'BLUE    '+remaining.blue);
    draw(last,end,1150,94,38,rose,'RED    '+remaining.red);
    last = end;
}
for (const cue of reveals) {
    const reveal = cue.reveal!;
    const at = cue.show!;
    score(at);
    const correct = reveal.team===reveal.color;
    const expected = {...remaining};
    if (reveal.color==='blue' || reveal.color==='red') expected[reveal.color]--;
    assert.deepEqual(reveal.remaining,expected);
    remaining = reveal.remaining;
    tone(at,correct?620:165);
    tone(at+.115,correct?930:116);
    const until = Math.min(at+2.15,reveals[reveals.indexOf(cue)+1]?.show ?? clock);
    const marker = correct ? (broadcast?'   HIT':'   +1') : '   MISS';
    draw(at,until,1030,594,34,palette[reveal.color],reveal.word+marker);
}
score(clock);
draw(0,reveals[0].show!,1030,594,25,gold,'Find your team’s words');
draw(finish+2.4,clock,1030,594,28,ice,'RING   /   LAST BLUE WORD');
draw(0,clock,1030,672,17,muted,'RECORDED PLAY    /    STAGED 3D    /    SYNTHETIC VOICES');
const cast = ['Claude  •  Opus 5','GPT-2  •  GPT-6 Luna','Gemini  •  3.8 Flash','GPT-1  •  GPT-6 Luna'];
if (broadcast) {
    const open = cues[2].start;
    draw(0,open,203,526,22,ice,'CLAUDE    +    GPT-2');
    draw(0,open,567,526,22,rose,'GEMINI    +    GPT-1');
    draw(0,open,203,552,18,ice,'Opus 5    /    GPT-6 Luna');
    draw(0,open,567,552,18,rose,'3.8 Flash    /    GPT-6 Luna');
    draw(cues[30].end,cues[32].start,1030,594,27,gold,'BLUE NEEDS A SWEEP');
    draw(cues[35].show!+2.15,cues[37].start,1030,594,28,rose,'RED GETS THE TURN');
    draw(cues[37].start,win,1030,594,27,gold,'ONE HIT WINS');
}
for (const [index,cue] of cues.entries()) {
    speech(cue);
    const {start,end,team,role} = cue;
    const host = role==='Host';
    const title = index<2?'WORD RELAY':start>=finish?'RED WINS':index===31?'MATCH POINT':
        broadcast && index===36?'BLUE MISSES':
        cue.clue.replace(' - ','   ×   ');
    draw(start,end,386,52,46,host?gold:palette[team],title);
    const seat = film.seats.findIndex((s:{name:string})=>s.name===role);
    const names = host?'HOST':cast[seat]+'    /    '+(seat===0||seat===3?'CLUE':'GUESSER');
    if (!broadcast || index>=2) draw(start,end,386,536,24,host?gold:palette[team],names);
    const words = cue.text.split(' ');
    const rows:string[] = [];
    for (const word of words) {
        if (!rows.length || rows.at(-1)!.length+word.length>46) rows.push(word);
        else rows[rows.length-1]+=' '+word;
    }
    assert(rows.length<=3);
    rows.forEach((row,i)=>draw(start,end,386,618+(i-(rows.length-1)/2)*36,31,ivory,row));
    if (!host && (seat===0 || seat===3)) tone(start+.04,team==='blue'?436:520,1400);
}
if (edit) {
    const {replay} = edit;
    speech(replay);
    draw(replay.start,replay.end,386,52,37,gold,'EARLIER    /    '+replay.clue);
    draw(replay.start,replay.end,386,536,24,gold,replay.role+'   /   REPLAY');
    draw(replay.start,replay.end,386,618,31,ivory,replay.text);
    draw(replay.start,replay.end,1030,594,25,gold,'LAST TIME IT HOPPED …');
    draw(replay.hit,replay.end,1030,633,30,ivory,replay.word+'   MISS');
    tone(replay.hit,165);
    tone(replay.hit+.115,116);
}
tone(win+.34,1240);
tone(win+.55,1550);
const buffer = Buffer.alloc(mix.length*2);
for (let i=0;i<mix.length;i++) buffer.writeInt16LE(Math.round(Math.max(-32000,Math.min(32000,mix[i]))),i*2);
writeFileSync(folder+'mix.pcm',buffer);
writeFileSync(folder+'captions.ass',lines.join('\n')+'\n');
const limit = Number(process.argv.slice(2).find(arg=>!arg.startsWith('--')) ?? clock);
const full = limit===clock;
assert(limit>0 && limit<=clock);
const id = callback ? 'word-reprise' : large ? 'word-large' : contact ? 'word-contact' : broadcast ? 'word-broadcast' : 'word-arena';
const output = full ? root+'archive/'+id : folder+'check-'+limit;
const stage = root+(contact?'word-contact/':'word-stage/');
for (let i=0;i<Math.ceil(Math.min(film.clock,limit)*film.fps);i++) assert(existsSync(stage+String(i).padStart(5,'0')+'.jpg'));
let timing = '';
if (edit) {
    const from = Math.round(edit.replay.original*film.fps);
    const cut = Math.round(edit.replay.start*film.fps);
    const until = from+Math.round(edit.duration*film.fps);
    timing = 'split=3[a][b][c];[a]trim=end_frame='+cut+',setpts=PTS-STARTPTS[lead];'+
        '[b]trim=start_frame='+from+':end_frame='+until+',setpts=PTS-STARTPTS[echo];'+
        '[c]trim=start_frame='+cut+',setpts=PTS-STARTPTS[tail];[lead][echo][tail]concat=n=3:v=1:a=0,';
}
ff('-framerate',String(film.fps),'-i',stage+'%05d.jpg','-f','s16le','-ar',String(rate),'-ac','1','-i',folder+'mix.pcm',
    '-vf',timing+'pad=1280:720:26:98:color=0x100e20,setsar=1,fps=24,ass='+folder+'captions.ass',
    '-t',String(limit),'-pix_fmt','yuv420p','-threads','4','-preset','veryfast','-crf','17','-movflags','+faststart',output+'.mp4');
if (full) {
    const hypothesis = 'Can viewers see the comeback and understand the final miss without knowing the game?';
    writeFileSync(output+'.json',JSON.stringify({...film,cues,clock,replay:edit?.replay,large,hypothesis,stage,contact,coverage,
        motionCrop:'720:400:26:98',broadcast},null,2));
    registerCuts(film.source,[...new Set(cues.flatMap(c=>c.refs))],cues.length,clock,{[id]:hypothesis},film.mode,
        [folder+'film.json','studio/word-arena.py','src/scripts/studio-word-match.ts']);
}
