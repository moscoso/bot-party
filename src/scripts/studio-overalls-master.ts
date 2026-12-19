import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { registerCuts } from './studio-register-cuts.ts';
import { matchingVoteAlternative } from './studio-advice.ts';
import { cameraRanges } from './studio-shot-holds.ts';

interface Word {text:string;startMs:number;endMs:number}
interface Cue {
    start:number;end:number;role:string;words:Word[];file:string;duration:number;
    refs:number[];text:string;round:number;
}
const root = 'exports/studio/';
const split = process.argv.includes('--split');
const folder = root+(split?'split-table/':'overalls/');
const held = process.argv.includes('--hold');
const shared = process.argv.includes('--shared');
const coverage = split && process.argv.includes('--coverage');
const pickup = coverage && process.argv.includes('--pickup');
const acting = pickup && process.argv.includes('--acting');
const challenge = process.argv.includes('--challenge');
const claims = process.argv.includes('--claims');
const witnesses = process.argv.includes('--witnesses');
if (witnesses) assert(claims);
if (claims) assert(challenge && !split);
const continuous = witnesses && process.argv.includes('--continuous');
function challengeName() {
    if (continuous) return 'overalls-continuous';
    if (witnesses) return 'overalls-witnesses';
    if (claims) return 'overalls-claims';
    return split ? 'split-challenge' : 'overalls-challenge';
}
const challengeId = challengeName();
if (challenge) assert(split ? acting : shared);
const stage = challenge ? root+challengeId+'/' : acting ? root+'split-acting/' : coverage ? root+'split-coverage/' : split ? root+'split-stage/' : shared ? root+'overalls-shared/' : held ? root+'overalls-held/' : root+'overalls-stage/';
const film = JSON.parse(readFileSync(folder+'film.json','utf8'));
const {fps,frames,seats,votes} = JSON.parse(readFileSync(stage+'frames.json','utf8'));
const cues:Cue[] = film.cues;
const sourceDuration = film.clock;
const tighten = split && !process.argv.includes('--raw');
const introduceRivals = tighten && !process.argv.includes('--wide');
// Keep the rendered acting clock intact after the prologue. The local host
// swallowed "Three", so start that sentence on "One vote" and put rounds in the guide.
const openingCut = tighten ? 3.2 : 0;
const rulesCut = tighten ? .8 : 0;
const originalRulesStart = cues[3].start;
const openingSpeed = cues[0].duration/(cues[0].duration-openingCut);
if (tighten) {
    film.hostEdit = {openingSpeed,rulesCut,originalRulesStart,sourceDuration,originalRules:cues[3].text};
    for (const [i,cue] of cues.entries()) {
        if (i===0) cue.duration-=openingCut;
        if (i===3) {
            cue.duration-=rulesCut;
            cue.text=cue.text.replace(/^Three rounds\. /,'');
        }
        cue.start-=(i>0?openingCut:0)+(i>3?rulesCut:0);
        cue.end-=openingCut+(i>=3?rulesCut:0);
    }
    film.clock-=openingCut+rulesCut;
}
const source = JSON.parse(readFileSync('data/games/'+film.source+'.json','utf8'));
const publicEvents = source.events.filter((event:{visibility:{scope:string}})=>event.visibility.scope==='public');
assert.deepEqual(publicEvents.filter((event:{type:string})=>event.type==='player.spoke')
    .map((event:{seq:number;data:{playerId:string;text:string}})=>[event.seq,event.data.playerId,event.data.text]),
    cues.filter(c=>c.role!=='Host').map(c=>[c.refs[0],c.role,c.text]));
// The board must show the actual simultaneous choices, even if a different
// distribution of individual ballots would have produced the same result.
const ballots = publicEvents.filter((event:{type:string})=>event.type==='vote.cast');
assert.equal(ballots.length,seats.length);
assert.deepEqual(seats,film.seats);
assert.deepEqual(Object.keys(votes).sort(),seats.map((seat:{name:string})=>seat.name).sort());
for (const {seq,data} of ballots) {
    assert.equal(votes[data.voterId].name,data.choice);
    assert.equal(film.votes[data.voterId],data.choice);
    assert(cues[16].refs.includes(seq));
}
const tips = split ? [
    'ONE NIGHT WEREWOLF     /     GPT-6 LUNA   vs   CLAUDE OPUS 5.5',
    'ONE SEER     /     Two players cannot both start with that card',
    'NIGHT ORDER     /     The Seer looks first. Swaps happen later.',
    'THREE ROUNDS     /     Tied for the most with two votes each? Both die.',
    'INSOMNIAC     /     Checks their own card after all swaps',
    'GPT-1   →   CLAUDE-1     /     First accusation',
    'CLAUDE-1   →   GPT-1     /     Same story, reversed',
    'ROBBER trades their own card    •    TROUBLEMAKER swaps two others',
    'OPEN QUESTION     /     Could the wolf card have moved?',
    'GPT-1     /     The Seer looks before any swaps',
    'CLAUDE-1     /     Why was GPT-1 so quick to accuse?',
    'CLAUDE-2’S THEORY     /     Both swap cards stayed in the center',
    'GPT-2 backs GPT-1     /     Stated intention, ballots still open',
    'GPT-1     /     If I started as Seer, I could not have been a wolf then',
    'CLAUDE-1     /     That only works if you believe GPT-1',
    'CLAUDE-2     /     Will the two witnesses stick together?',
    'SIMULTANEOUS VOTE     /     GPT-1   2     •     CLAUDE-1   2     /     BOTH OUT',
    'CLAUDE-2     /     Asked for unity, then voted against GPT-1',
    'CLAUDE-2     /     Public ballot explanation, read by the host',
    'CLAUDE-1 WAS THE WOLF     /     VILLAGE WINS     •     GPT-1 WAS THE REAL SEER',
] : [
    'ONE NIGHT WEREWOLF     /     GPT-6 LUNA   •   CLAUDE OPUS 5   •   GEMINI 3.8 FLASH',
    '4 PLAYERS    +    3 CENTER CARDS                2 WOLVES IN THE DECK',
    'ROBBER    /    Secretly trades with another player and sees the new card',
    'MOST VOTES ELIMINATES YOU    /    Ties count    •    Two votes minimum',
    'VILLAGER    /    No night action    •    Only one in the deck',
    'SEER    /    Can check another player’s starting card',
    'NIGHT ORDER    /    The Seer checks first. The Robber acts next.',
    'COMPETING CLAIMS    /    One Villager card. Two farmers.',
    'INSOMNIAC    /    Checks their own card at dawn',
    'IF NO PLAYER IS A WOLF    /    The village must avoid an elimination',
    'THE SWITCH    /    Gemini first claimed Villager, then Insomniac',
    'CLAUDE’S CASE    /    The two GPTs agree about Claude’s starting card',
    'GEMINI’S CASE    /    Did GPT-1 copy GPT-2’s story?',
    'GPT-2    /    From suggesting no elimination to accusing Gemini',
    'THE ACCUSATION    /    Did Gemini change stories to escape the vote?',
    'FINAL SPEAKER    /    Everyone votes at once',
    'THE VOTE    /    Gemini  3       GPT-1  1',
    'NIGHT REPLAY    /    Starting cards',
    'NIGHT REPLAY    /    The real Robber makes the trade',
    'GEMINI WAS THE WOLF    /    THE VILLAGE WINS',
];
const cast = seats.map((seat:{name:string})=>seat.name);
if (split) {
    const comparison = matchingVoteAlternative(publicEvents,cast,'Claude-2','GPT-2');
    assert(comparison);
    assert.deepEqual(comparison.actual.eliminated,['GPT-1','Claude-1']);
    assert.deepEqual(comparison.ifMatched.eliminated,['Claude-1']);
    assert.equal(comparison.ifMatched.counts['Claude-1'],3);
    assert.equal(comparison.ifMatched.counts['GPT-1'],1);
    film.hindsight = {...comparison,start:cues[19].start+2.65,
        guide:'IF CLAUDE-2 HAD MATCHED GPT-2     /     3–1     •     Only the wolf goes out'};
}
const models = split ? ['GPT-6 LUNA','OPUS 5.5','OPUS 5.5','GPT-6 LUNA'] : ['GPT-6 LUNA','OPUS 5','3.8 FLASH','GPT-6 LUNA'];
const colors = ['FFCE78','65B1FF','FFBCDA','CEFF70'];
const style = (name:string,size:number,color:string) =>
    'Style: '+name+',Segoe UI,'+size+',&H00'+color+',&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1';
const ass = [
    '[Script Info]','ScriptType: v4.00+','PlayResX: 960','PlayResY: 604','WrapStyle: 2',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    style('Subtitle',32,'FFFFFF'),style('Guide',23,'96DDFF'),style('Note',15,'C0AF9F'),
    style('Card',21,'211309'),style('Host',23,'F4E0D0'),
    ...colors.map((color,i)=>style('Seat'+i,23,color)),
    '[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
];
function timestamp(t:number) {
    const ticks = Math.round(t*100);
    return '0:'+String(Math.floor(ticks/6000)).padStart(2,'0')+':'+
        String(Math.floor(ticks/100)%60).padStart(2,'0')+'.'+String(ticks%100).padStart(2,'0');
}
function label(text:string,style:string,start:number,end:number,y:number,x=480) {
    assert(!/[{}\\\r\n]/.test(text));
    ass.push('Dialogue: 0,'+timestamp(start)+','+timestamp(end)+','+style+',,0,0,0,,{\\pos('+x+','+y+')}'+text);
}
function caption(cue:Cue) {
    const tokens = cue.text.split(' ');
    const lines:{text:string;at:number}[] = [];
    let count = 0;
    for (const [i,word] of tokens.entries()) {
        const last = lines.at(-1);
        const at = cue.words.length ? cue.words[i].startMs/1000 : cue.duration*count/cue.text.length;
        if (!last || last.text.length+word.length>=52) lines.push({text:word,at});
        else last.text+=' '+word;
        count+=word.length+1;
    }
    // Avoid a single-word page at the end of an otherwise complete sentence.
    if (lines.length%2 && lines.length>=3 && lines.at(-1)!.text.length<18) {
        const last = lines.pop()!;
        const previous = lines.pop()!;
        const joined = previous.text+' '+last.text;
        const split = joined.lastIndexOf(' ',Math.floor(joined.length*.55));
        lines.push({text:joined.slice(0,split),at:previous.at},
            {text:joined.slice(split+1),at:previous.at+(last.at-previous.at)*split/previous.text.length});
    }
    for (let i=0;i<lines.length;i+=2) {
        const from = cue.start+lines[i].at;
        const until = cue.start+(lines[i+2]?.at ?? cue.duration+.08);
        label(lines[i].text,'Subtitle',from,until,lines[i+1]?531:547);
        if (lines[i+1]) label(lines[i+1].text,'Subtitle',from,until,564);
    }
}
for (const [i,cue] of cues.entries()) {
    const seat = cast.indexOf(cue.role);
    if (witnesses && i===11) {
        const at = (token:string)=>cue.start+cue.words.find(word=>word.text===token)!.startMs/1000;
        const moment = at('Seer')*fps;
        const shot = cameraRanges(frames).find(range=>range.from<=moment && range.until>moment);
        assert(shot);
        const seer = continuous ? shot.from/fps : at('Seer')-.45;
        const robber = at('Robber');
        const end = continuous ? shot.until/fps : at('Clean.')+.93;
        film.claimGuides = [
            {from:seer,to:robber,text:'GPT-2 CLAIMS SEER     /     Saw Claude’s Villager card',refs:[73,130]},
            {from:robber,to:end,text:'GPT-1 CLAIMS ROBBER     /     Says they took that same card',refs:[79,130]},
        ];
        label(tips[i],'Guide',cue.start,seer,18);
        for (const guide of film.claimGuides) label(guide.text,'Guide',guide.from,guide.to,18);
        label(tips[i],'Guide',end,cue.end,18);
    } else if (split && i===11) {
        const request = cue.words.find(word=>word.text==='GPT-2,');
        assert(request && cue.refs[0]===135);
        film.request = {start:cue.start+request.startMs/1000,guide:'CLAUDE-2 TO GPT-2     /     “We vote together. Don’t split.”'};
        label(tips[i],'Guide',cue.start,film.request.start,18);
        label(film.request.guide,'Guide',film.request.start,cue.end,18);
    } else if (split && i===19) {
        label(tips[i],'Guide',cue.start,film.hindsight.start,18);
        label(film.hindsight.guide,'Guide',film.hindsight.start,cue.end,18);
    } else label(tips[i],'Guide',cue.start,cue.end,18);
    if (i===0 && introduceRivals) {
        cast.slice(0,2).forEach((name:string,n:number)=>{
            label(name+'   /   '+models[n]+'   /   CLAIMS SEER','Seat'+n,0,cue.end,495,240+480*n);
        });
        film.hostEdit.opening = 'Crop to first two seats during the two claims. Restore four seats for the rules.';
    } else if (witnesses && i===11) {
        const [first,last] = film.claimGuides;
        const speaker = 'ROUND 2    /    Claude    •    OPUS 5    /    SPEAKING';
        label(speaker,'Seat1',cue.start,first.from,495);
        cast.forEach((name:string,n:number)=>label(n===1?'Claude   /   SPEAKING':name,
            'Seat'+n,first.from,last.to,495,120+240*n));
        label(speaker,'Seat1',last.to,cue.end,495);
    } else if (i<4 || i===16 || i===19) {
        cast.forEach((name:string,n:number)=>label(name+'   /   '+models[n],'Seat'+n,cue.start,cue.end,495,120+240*n));
    } else if (seat>=0) {
        label('ROUND '+cue.round+'    /    '+cue.role+'     •     '+models[seat]+'     /     SPEAKING',
            'Seat'+seat,cue.start,cue.end,495);
    } else label(split?'HOST     /     CLAUDE-2’S BALLOT':'HOST     /     RECONSTRUCTION','Host',cue.start,cue.end,495);
    caption(cue);
}
label('PUBLIC PLAY    /    SYNTHETIC VOICES    /    STAGED 3D PREVIEW','Note',0,film.clock,593);
const before = cues[17].start;
const after = cues[18].start;
if (!split) for (const [from,to,swapped] of [[before,after+.22,false],[after+2.42,cues[19].start,true]] as const) {
    label('GPT-1','Seat0',from,to,150,165);
    label('Gemini','Seat2',from,to,150,793);
    label(swapped?'ROBBER':'WOLF','Card',from,to,258,165);
    label(swapped?'WOLF':'ROBBER','Card',from,to,258,793);
}
writeFileSync(folder+'captions.ass',ass.join('\n')+'\n');
const rate = 44100;
const mix = new Float32Array(Math.ceil(film.clock*rate));
for (const [i,cue] of cues.entries()) {
    const filter = tighten && i===0 ? ['-af','atempo='+openingSpeed] :
        tighten && i===3 ? ['-ss',String(rulesCut)] : [];
    const pcm = ff('-i',cue.file,...filter,'-ac','1','-ar',String(rate),'-f','s16le','-');
    const toleranceSeconds = tighten && i===0 ? .08 : .02;
    assert(Math.abs(pcm.length/2/rate-cue.duration)<toleranceSeconds);
    let square = 0;
    let peak = 0;
    for (let i=0;i<pcm.length;i+=2) {
        const value = pcm.readInt16LE(i);
        square+=value*value;
        peak = Math.max(peak,Math.abs(value));
    }
    const gain = Math.min(2500/Math.sqrt(2*square/pcm.length),30000/peak);
    const offset = Math.round(rate*cue.start);
    for (let i=0;i<pcm.length/2;i++) mix[offset+i]+=gain*pcm.readInt16LE(i*2);
}
if (pickup) {
    // Repair the clipped onset with the same host's consonant, then
    // crossfade back before the vowel so the pitch stays continuous.
    assert.equal(film.project,'retake-91a63ccdafa23ee6');
    const from = Math.round(rate*cues[17].start);
    const to = Math.round(rate*cues[19].start);
    const length = 4700;
    for (let i=0;i<length;i++) {
        const fade = Math.min(1,(length-i)/1100);
        mix[to+i] = mix[from+i]*fade + mix[to+i]*(1-fade);
    }
    film.hostEdit.pickup = {word:'Claude',fromCue:17,toCue:19,seconds:length/rate};
}
function impact(time:number,pitch:number) {
    const from = Math.round(time*rate);
    for (let n=0;n<rate*.23;n++) {
        const t = n/rate;
        mix[from+n]+=4700*Math.sin(2*Math.PI*pitch*t)*Math.exp(-t*39);
    }
}
for (let i=0;i<4;i++) impact((.92+i*.49)/openingSpeed,265+i*22);
impact(cues[16].start-.32,145);
impact(split?cues[19].start:after+2.22,215);
const buffer = Buffer.alloc(mix.length*2);
for (let i=0;i<mix.length;i++) buffer.writeInt16LE(Math.round(Math.max(-32000,Math.min(32000,mix[i]))),2*i);
writeFileSync(folder+'mix.pcm',buffer);
const limit = Number(process.argv.slice(2).find(arg=>!arg.startsWith('--')) ?? film.clock);
assert(limit>0 && limit<=film.clock);
const full = limit===film.clock;
for (let i=0;i<Math.ceil((limit+openingCut+rulesCut)*fps);i++) assert(existsSync(stage+String(i).padStart(5,'0')+'.jpg'));
const id = challenge ? challengeId : acting ? 'split-acting' : pickup ? 'split-verdict' : coverage ? 'split-witness' : split ? 'split-court' : shared ? 'overalls-shared' : held ? 'overalls-held' : 'overalls-table';
const output = full ? root+'archive/'+id : folder+(split && !tighten?'raw-':introduceRivals?'rivals-':'check-')+limit;
assert(!full || !split || introduceRivals);
const timing = tighten ? "settb=AVTB,setpts='(T-min(T*"+(1-1/openingSpeed)+","+openingCut+")-clip(T-"+originalRulesStart+",0,"+rulesCut+"))/TB'," : '';
// Reframe only the unvoiced players during host narration. Use the original
// poses in order so the cut to the rules never repeats any spoken footage.
const framing = introduceRivals ?
    'split=2[table][left];[left]trim=end='+cues[0].end+',crop=336:154:0:30,scale=640:294[pair];[table][pair]overlay=eof_action=pass:repeatlast=0,' : '';
ff('-framerate',String(fps),'-i',stage+'%05d.jpg','-f','s16le','-ar',String(rate),'-ac','1','-i',folder+'mix.pcm',
    '-vf',timing+framing+'scale=960:440,pad=960:604:0:36:color=0x080f20,setsar=1,fps=24,ass='+folder+'captions.ass',
    '-t',String(limit),'-pix_fmt','yuv420p','-threads','4','-preset','veryfast','-crf','17','-movflags','+faststart',output+'.mp4');
if (full) {
    assert.equal(frames.length,Math.ceil(sourceDuration*fps));
    const refs = [...new Set([...cues.flatMap(c=>c.refs),...film.reveal.map((_:unknown,i:number)=>(split?216:191)+i)])];
    const hypothesis = split ? 'Can viewers explain why Claude-2 split the vote and what it cost?' :
        'Can viewers follow both the competing Villager claims and the reversal of teams?';
    writeFileSync(output+'.json',JSON.stringify({...film,tips,fps,hypothesis},null,2));
    registerCuts(film.source,refs,cues.length,film.clock,{[id]:hypothesis},film.mode);
}
