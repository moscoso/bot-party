import { publicRetries } from './studio-retries.ts';
import { readFileSync, writeFileSync } from 'node:fs';
import { latePayoffs } from './studio-delayed.ts';
// @ts-expect-error Studio canvas encoder
import { encode } from '../../studio/encode.mjs';

interface Turn {
    team: 'red' | 'blue';
    clue: string;
    intended: string[];
    guess: string;
    outcome: 'correct' | 'neutral' | 'assassin' | 'opponent';
}
const seed = Number(process.argv[2]);
const source = 'exports/studio/local-play/' + seed + '/game.json';
const game = JSON.parse(readFileSync(source,'utf8'));
const [delayed] = latePayoffs(game.events);
const repeated = publicRetries(game.events)?.[0];
const story = delayed ?? (repeated && repeated.references.length >= 3 ? {...repeated,hit:-1} : undefined);
if (!story || game.events.at(-1).type !== 'codenames.result') throw Error('No completed delayed hit');
const replay = process.argv.includes('--echo');
const path = 'exports/studio/archive/local-' + seed + (replay ? '-story' : '-race');
const blueFirst = game.events[1].data.team === 'blue';
const left = {blue: blueFirst ? 9 : 8, red: blueFirst ? 8 : 9};
let clock = 0;
const scenes: Array<Turn & {
    seq:number; hit:boolean; start:number; duration:number;
    before:typeof left; after:typeof left;
}> = [];
for (const event of game.events) {
    if (event.type !== 'codenames.turn') continue;
    const turn:Turn = event.data;
    const before = {...left};
    if (turn.outcome === 'correct') left[turn.team]--;
    if (turn.outcome === 'opponent') left[turn.team === 'blue' ? 'red' : 'blue']--;
    if (event.seq < story.references[0]) continue;
    const hit = event.seq === story.hit;
    const duration = event === game.events.at(-2) ? 4 : hit && replay ? 5.5 : turn.outcome === 'assassin' ? 4 : turn.team === story.team ? 3.25 : 2.25;
    scenes.push({...turn, seq:event.seq, hit, start:clock, duration, before, after:{...left}});
    clock += duration;
}
const gifts = scenes.filter(s => s.team !== game.events.at(-1).data.winner && s.outcome === 'opponent').length;
const film = {gifts,source, story, scenes, clock, fps:20, replay, model:game.model,
    winner:game.events.at(-1).data.winner,
    mode:'Offline self-play. One guess each. Viewer sees both targets. Earlier turns omitted.',
    hypothesis:!delayed ? 'Do repeated misses and gifted points tell the race?' : 'Replaying the failed clues at the accidental hit makes the coincidence legible.'};
type Film = typeof film;

function draw(frame:number, film:Film) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const time = frame / film.fps;
    const scene = film.scenes.filter(s => time >= s.start).at(-1)!;
    const age = time - scene.start;
    const accent = {blue:'#63e0ff',red:'#ff8679'};
    const color = accent[scene.team];
    const ink = '#091328', white = '#f8f3dc', gold = '#ffcf55';
    const drop = scene.team === film.story.team ? 1.45 : 1;
    const shown = age >= drop;
    function label(value:string,x:number,y:number,size:number,fill=white,max=900) {
        ctx.font = '900 ' + size + 'px Arial';
        ctx.fillStyle = fill;
        ctx.textAlign = 'center';
        ctx.fillText(value,x,y,max);
    }
    function plate(x:number,y:number,w:number,h:number,fill:string) {
        ctx.fillStyle=fill;
        ctx.beginPath();
        ctx.roundRect(x,y,w,h,16);
        ctx.fill();
    }
    ctx.fillStyle=ink;
    ctx.fillRect(0,0,960,540);
    const glow = ctx.createRadialGradient(480,330,0,480,330,530);
    glow.addColorStop(0,color+'39');
    glow.addColorStop(1,ink);
    ctx.fillStyle=glow;
    ctx.fillRect(0,0,960,540);
    label('QWEN 2.5  1.5B    /    LOCAL SELF-PLAY',480,34,17,'#b6bbd4');
    const score = shown ? scene.after : scene.before;
    label('BLUE   '+score.blue+' LEFT',156,84,29,accent.blue);
    label('RED   '+score.red+' LEFT',804,84,29,accent.red);
    label(scene.team.toUpperCase() + ' TO GUESS',480,83,24,color);
    const focus = film.replay && scene.hit && age > drop + 0.55;
    const loss = shown && scene.outcome === 'assassin';
    label(focus ? 'FINALLY!   /   TARGET WAS '+scene.intended[0] : 'TARGET   /   '+scene.intended[0],480,146,35,gold);
    const incoming = Math.max(0,1-age*4);
    plate(47-incoming*370,184,379,148,color);
    label('CLUE',236-incoming*370,219,20,ink);
    label(scene.clue,236-incoming*370,294,57,ink,335);
    label('→',480,278,64);
    const motion = Math.max(0,1-(age-drop)*5);
    const y = shown ? 184 - 38 * motion : 184;
    plate(534,y,379,148,shown ? loss ? '#ff594b' : white : '#253551');
    label('GUESS',724,y+35,20,shown ? ink : white);
    label(shown ? scene.guess : '?',724,y+110,57,shown ? ink : color,335);
    const finish = shown && scene.seq === film.scenes.at(-1)!.seq;
    const opponent = scene.team === 'red' ? 'BLUE' : 'RED';
    const result = finish && !loss ? film.winner.toUpperCase()+' WINS   /   ALL WORDS FOUND' : loss ? 'ASSASSIN   /   '+film.winner.toUpperCase()+' WINS' :
        scene.outcome === 'neutral' ? 'NEUTRAL   /   NO POINT' :
        scene.outcome === 'opponent' ? opponent + ' GETS THE POINT' :
        scene.intended.includes(scene.guess) ? 'ON TARGET   +1' : scene.team.toUpperCase()+' SCORES   /   WRONG TARGET';
    label(shown ? result : 'One clue. One guess.',480,398,33,loss ? accent.red : white);
    if (focus) {
        const count = Math.min(film.story.clues.length,1+Math.floor((age-drop-0.55)/0.48));
        const recap = film.story.clues.slice(0,count).join('   ·   ');
        label(recap + (age > 3.9 ? '    →    ' + film.story.word : ''),480,463,32,gold,850);
    } else {
        const tries = film.story.references.indexOf(scene.seq);
        const note = finish && !loss ? film.gifts + ' points from opposing guesses shown.' : loss ? 'The assassin ends the game immediately.' :
            tries >= 0 && film.replay ? 'Trying for ' + film.story.word + '    /    Attempt ' + (tries+1) :
            'The guesser sees the clue and board. The target is hidden.';
        label(note,480,460,23,tries >= 0 && film.replay ? gold : '#bac7dd');
    }
    ctx.fillStyle=color;
    ctx.fillRect(0,530,960*time/film.clock,10);
    return canvas.toDataURL('image/jpeg',0.92).split(',')[1];
}

const samples = new Float32Array(Math.ceil(clock*44100));
function ping(start:number,hz:number) {
    for (let i=0;i<20000;i++) {
        const t=i/44100;
        samples[Math.round(start*44100)+i] += 0.17*Math.sin(2*Math.PI*hz*t)*Math.exp(-10*t);
    }
}
for (const scene of scenes) {
    const at = scene.start + (scene.team===story.team ? 1.45 : 1);
    if (scene.hit && replay) {
        story.clues.forEach((_,i) => ping(at + 0.55 + i*0.48, 440*Math.pow(2,i/4)));
        ping(at + 2.45,880);
    }
    ping(scene.start,330);
    ping(at,scene.outcome==='correct' ? 660 : 220);
    ping(at+0.16,scene.outcome==='correct' ? 880 : 147);
}
writeFileSync(path+'.json',JSON.stringify(film,null,2));
writeFileSync(path+'.f32',Buffer.from(samples.buffer));
await encode(path,film,draw);
