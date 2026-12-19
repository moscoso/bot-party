import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { registerCuts } from './studio-register-cuts.ts';

const pickup = process.argv.includes('--pickup');
const version = pickup ? 'wolf-table-v2' : 'wolf-table-v1';
const folder = 'exports/studio/'+version+'/';
const voice = 'exports/studio/retake-7b9a70ff89c3fe0b/';
const labeled = process.argv.includes('--roles');
if (labeled) assert(pickup);
const edition = labeled ? 'wolf-table-roles' : version;
const base = 'exports/studio/archive/'+edition;
interface Cue {speaker:number;role:string;start:number;end:number;duration:number;text:string;file:string}
const film = JSON.parse(readFileSync(folder+'timeline.json','utf8'));
const cues:Cue[] = film.cues;
const replay = JSON.parse(readFileSync('data/games/'+film.source+'.json','utf8'));
const ballots = new Map<string,string>();
for (const event of replay.events) {
    if (event.type === 'vote.cast' && event.visibility.scope === 'public') {
        ballots.set(event.data.voterId,event.data.choice);
    }
}
assert.equal(ballots.size,5);
assert.equal([...ballots.values()].filter(choice=>choice==='Claude-2').length,4);
const colors = ['67ffca','ffb252','81d9ff','d8b6ff','ff919f'];
const tips = [
    'ONE NIGHT WEREWOLF     /     CLAUDE OPUS 5.5   vs   GPT-6 LUNA',
    '5 PLAYERS     +     3 CENTER CARDS     /     2 WOLVES IN THE DECK',
    'NIGHT     /     YOUR FINAL CARD DECIDES YOUR TEAM',
    'MOST VOTES LOSES     /     AT LEAST TWO VOTES REQUIRED',
    'DAWN     /     TWO ROUNDS OF TALK     /     ONE VOTE EACH',
    'INSOMNIAC     /     Checks their own card at dawn',
    'ROBBER     /     Trades with a player and looks at the new card',
    'SEER     /     Can check another player’s starting card',
    'TROUBLEMAKER     /     Can swap two other players’ cards',
    'DRUNK     /     Swaps with the center without looking',
    'NIGHT ORDER     /     Robber    →    Troublemaker    →    Drunk',
    'CLAIM     /     The Robber left a card behind',
    'DISPUTED     /     Who held the Drunk after the swap?',
    'CLAUDE-2’S THEORY     /     Wolf     •     Wolf     •     Troublemaker',
    'QUESTION     /     Does losing a card cancel its action?',
    'COUNTERCLAIM     /     Are Claude-1 and GPT-1 protecting each other?',
    'SIMULTANEOUS VOTE     /     Claude-2    4         Claude-1    1',
    'REPLAY     /     Claude-2 on left     •     GPT-3 on right',
    'REPLAY     /     Claude-2 trades the gold card for a center card',
    'CLAUDE-2     /     WEREWOLF                     VILLAGE WINS',
];
const video = ['scale=960:441','pad=960:604:0:36:color=0x080f20','setsar=1','fps=24'];
let label = 0;
function title(text:string,from:number,to:number,y:number,size:number,color:string,x='(w-tw)/2') {
    const file = folder+'title-'+(label++)+'.txt';
    writeFileSync(file,text);
    video.push("drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':textfile="+file+
        ':expansion=none:fontcolor=0x'+color+':fontsize='+size+':x='+x+':y='+y+
        ":enable='gte(t,"+from+")*lt(t,"+to+")'");
}
const audio:string[] = [];
const inputs:string[] = [];
for (const [index,cue] of cues.entries()) {
    const {start,end,speaker} = cue;
    const wide = [0,4,16].includes(index) || (pickup && index===1);
    title(tips[index],start,end,7,18,'ffd692');
    if (wide) {
        film.seats.forEach((seat:{name:string},i:number) => {
            const vote = ballots.get(seat.name);
            assert(vote);
            const voting = index===16 && pickup;
            title(seat.name+(voting ? ' → '+vote : ''),start,end,482,voting ? 16 : 21,colors[i],(132+i*174)+'-tw/2');
        });
    } else {
        const model = cue.role.startsWith('Claude') ? 'OPUS 5.5' : 'GPT-6 LUNA';
        const name = speaker < 0 ? 'HOST     /     SYNTHETIC COMMENTARY' :
            'ROUND '+(index<10 ? 1 : 2)+'     /     '+cue.role+'     •     '+model+'     /     SPEAKING';
        if (pickup && speaker>=0) {
            const listener = film.targets[index];
            title(name,start,end,483,18,colors[speaker],'45');
            for (let at=start+4.6; at<start+cue.duration; at+=7) {
                title('ON CAMERA    /    '+film.seats[listener].name,at,Math.min(at+2.4,start+cue.duration),
                    483,18,colors[listener],'w-tw-45');
            }
        } else title(name,start,end,483,19,colors[speaker] ?? 'a1bfd6');
    }
    // Break at word boundaries and snap approximate page changes to nearby quiet syllable gaps.
    const pcm = ff('-i',voice+cue.file,'-ar','8000','-ac','1','-f','s16le','-');
    const lines:string[] = [];
    for (const word of cue.text.split(/\s+/)) {
        if (!lines.length || lines.at(-1)!.length+word.length>51) lines.push(word);
        else lines[lines.length-1] += ' '+word;
    }
    let from = start;
    for (let n=0;n<lines.length;n+=2) {
        let to = start+cue.duration;
        if (n+2 < lines.length) {
            const estimate = cue.duration*lines.slice(0,n+2).join(' ').length/cue.text.length;
            let best = Infinity;
            for (let offset=-.72;offset<=.72;offset+=.03) {
                const sample = Math.floor((estimate+offset)*8000);
                if (sample<320 || sample+320>=pcm.length/2) continue;
                let score = Math.abs(offset)*120000;
                for (let j=sample-320;j<sample+320;j++) score+=Math.abs(pcm.readInt16LE(j*2));
                if (score<best) { best=score; to=start+estimate+offset; }
            }
        }
        title(lines[n],from,to,517,26,'ffffff');
        if (lines[n+1]) title(lines[n+1],from,to,551,26,'ffffff');
        from = to;
    }
    // Same player and name, lifted from the second public turn. Keep the
    // original files, line lengths and caption timing intact.
    let recording = voice+cue.file;
    if (index === 6) {
        recording = folder+'robber-repair.wav';
        assert.equal(cue.role,cues[12].role);
        ff('-i',voice+cue.file,'-i',voice+cues[12].file,'-filter_complex',[
            '[0:a]atrim=end=0.54,asetpts=PTS-STARTPTS[a]',
            '[1:a]atrim=start=5.79:end=6.33,asetpts=PTS-STARTPTS,afade=t=in:d=0.008,afade=t=out:st=0.51:d=0.03,atempo=0.87,apad,atrim=duration=0.76,asplit[b][d]',
            '[0:a]atrim=start=1.30:end=7.05,asetpts=PTS-STARTPTS,afade=t=in:d=0.012[c]',
            '[0:a]atrim=start=7.81,asetpts=PTS-STARTPTS[e]',
            '[a][b][c][d][e]concat=n=5:v=0:a=1[repaired]',
        ].join(';'),'-map','[repaired]',recording);
    }
    inputs.push('-i',recording);
    audio.push('['+(index+1)+':a]aresample=44100,adelay='+Math.round(start*1000)+
        ',apad,atrim=duration='+film.clock+'[a'+index+']');
}
if (labeled) {
    // Keep the labels on settled cards. Leave the moving cards clear during each crossing.
    const first = cues[17].start;
    const second = cues[18].start;
    const reveal = cues[19].start;
    title('DRUNK',first+.2,first+1.6,209,19,'ffffff','298-tw/2');
    title('ROBBER',first+.2,first+1.6,209,19,'ffffff','633-tw/2');
    title('DRUNK',first+3.5,reveal+1.15,209,19,'0a1326','633-tw/2');
    title('ROBBER',first+3.5,second+1.06,209,19,'0a1326','298-tw/2');
    title('ROBBER',second+2.94,reveal+1.15,370,19,'0a1326','648-tw/2');
    title('WOLF',reveal,reveal+1.15,209,21,'0a1326','298-tw/2');
}
title('PUBLIC GAMEPLAY    /    SYNTHETIC VOICES    /    STAGED 3D PREVIEW',0,film.clock,586,12,'96a7bd');
audio.push(cues.map((_,i)=>'[a'+i+']').join('')+'amix=inputs='+cues.length+
    ':duration=first,volume='+cues.length+',alimiter=limit=0.92[mix]');
const filters = folder+'assembly.txt';
writeFileSync(filters,['[0:v]'+video.join(',')+'[screen]',...audio].join(';'));
const check = process.argv.includes('--check');
const output = check ? folder+'first-round' : base;
const count = Math.ceil(film.clock*film.fps);
if (!check) for (let n=0;n<count;n++) assert(existsSync(folder+String(n).padStart(5,'0')+'.jpg'));
ff('-framerate',String(film.fps),'-i',folder+'%05d.jpg',...inputs,'-filter_complex_script',filters,
    '-map','[screen]','-map','[mix]','-t',String(check ? cues[11].start : film.clock),'-threads','4','-preset','veryfast',
    '-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',output+'.mp4');
ff('-i',output+'.mp4','-f','null','-');
const episode = JSON.parse(readFileSync(voice+'episode.json','utf8'));
writeFileSync(output+'.json',JSON.stringify({...episode,...film,tips,ballots:Object.fromEntries(ballots),
    pronunciationEdit:'Both readings of Claude-2 in event 95 use the same name from GPT-3 in event 176.'},null,2));
if (!check) {
    const publicEvents = replay.events.filter((event:{visibility:{scope:string}}) => event.visibility.scope==='public');
    const spoken = publicEvents.filter((event:{type:string})=>event.type==='player.spoke');
    assert.deepEqual(cues.filter(c=>c.speaker>=0).map(c=>[c.role,c.text]),
        spoken.map((event:{data:{playerId:string;text:string}})=>[event.data.playerId,event.data.text]));
    const refs:number[] = [...new Set<number>([...episode.cues.flatMap((cue:{refs:number[]})=>cue.refs),
        257,258,259,260,261])].sort((a,b)=>a-b);
    for (const seq of refs) assert(publicEvents.some((event:{seq:number})=>event.seq===seq));
    registerCuts(film.source,refs,cues.length,film.clock,{[edition]:
        'Can a newcomer explain how the Drunk became a wolf after watching the entire match?'},
        'Staged 6 fps 3D preview, recorded public dialogue with synthetic voices, scripted host and reconstructed card movement.');
}
