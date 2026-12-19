import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/archive/';
const film = JSON.parse(readFileSync(root + 'swap-ballot.json', 'utf8'));
const game = JSON.parse(readFileSync('data/games/' + film.source + '.json', 'utf8'));
const votes = game.events.filter((event: {type:string; visibility:{scope:string}}) =>
    event.type === 'vote.cast' && event.visibility.scope === 'public');
const seats = ['Claude-1','GPT-2','GPT-1','Claude-2'];
const choices = seats.map(id => votes.find((event: {data:{voterId:string}}) => event.data.voterId === id).data.choice);
assert.deepEqual(choices, ['Claude-2','Claude-2','Claude-2','GPT-2']);
const output = root + 'spread-final';
writeFileSync(output + '.json', JSON.stringify({
    source: film.source, baseline: 'swap-ballot', cuts: [[17.56,35.5],[43.46,48.71]],
    evidence: [85,101,130,131,132,133,140], seats, choices, hold: 1.25,
    hypothesis: 'Three identical votes immediately after the instruction to spread them can deliver the joke silently.',
    omitted: 'Opening and GPT-2 ballot explanation. Retains synthesized public excerpts and host ending.',
},null,2));

function label(text: string, x: number, y: number, size: number, color: string) {
    return "drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='" + text +
        "':fontsize=" + size + ':fontcolor=' + color + ':x=' + x + '-text_w/2:y=' + y;
}
const ballot = [
    'drawbox=x=0:y=42:w=960:h=58:color=0x0d1c30:t=fill',
    label('SIMULTANEOUS VOTE',480,52,31,'white'),
    'drawbox=x=0:y=170:w=960:h=202:color=0x11263a:t=fill',
    ...choices.flatMap((choice,index) => {
        const x = 156 + 216 * index;
        return [label('VOTED FOR',x,207,18,'white'),
            label(choice,x,247,36,index === 3 ? '0x5fffc9' : '0xffb35e')];
    }),
].map(filter => filter + ':enable=gte(t\\,18.16)').join(',');
const graph = [
    '[0:v]trim=17.56:35.5,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=1.25,setpts=N/(24*TB),' + ballot + '[v]',
    '[0:a]atrim=17.56:35.5,asetpts=PTS-STARTPTS,apad=pad_len=60000[a]',
    '[0:v]trim=43.46:48.71,setpts=PTS-STARTPTS,' +
        'drawbox=x=0:y=42:w=960:h=58:color=0x0d1c30:t=fill,' + label('CLAUDE-2 NEVER SWAPPED THE GPTs',480,53,30,'white') + '[r]',
    '[0:a]atrim=43.46:48.71,asetpts=PTS-STARTPTS[s]',
    '[v][a][r][s]concat=n=2:v=1:a=1[out][sound]',
];
ff('-i',root + 'swap-ballot.mp4','-filter_complex',graph.join(';'),'-map','[out]','-map','[sound]',
    '-threads','3','-preset','veryfast','-crf','17',output + '.mp4');

