import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { registerCuts } from './studio-register-cuts.ts';

const root = 'exports/studio/';
const baseline = 'wolf-table-stakes';
const id = 'wolf-table-ballots';
const folder = root+'wolf-ballot-hidden/';
const read = (file:string) => JSON.parse(readFileSync(file+'.json','utf8'));
const film = read(root+'archive/'+baseline);
const {fps,start,votes} = read(folder+'frames');
const end = film.cues[16].start;
const output = root+'archive/'+id;
const active = ":enable='gte(t,"+start+")*lt(t,"+end+")'";
const font = "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':";
const colors = ['67ffca','ffb252','81d9ff','d8b6ff','ff919f'];
const labels = film.seats.map((seat:{name:string},i:number) =>
    font+"text='"+seat.name+"':fontsize=21:fontcolor=0x"+colors[i]+
    ':x='+(110+185*i)+'-tw/2:y=482'+active);
const graph = [
    '[1:v]scale=960:440,setsar=1,fps=24,setpts=PTS-STARTPTS+'+start+'/TB[table]',
    '[0:v][table]overlay=y=36:eof_action=pass'+active+'[shot]',
    '[shot]drawbox=x=0:y=478:w=960:h=35:color=0x080f20:t=fill'+active+','+labels.join(',')+'[named]',
    "[named]drawbox=x=0:y=0:w=960:h=36:color=0x080f20:t=fill:enable='between(t,155.125,156.69)'[ready]",
    '[ready]'+font+"text='ONE VOTE EACH     /     REVEAL TOGETHER':fontsize=18:fontcolor=0xffd692:"+
        "x=(w-tw)/2:y=7:enable='between(t,155.125,156.69)'[screen]",
];
// A single synchronized wooden snap, with a short decay before the host speaks.
const rate = 44100;
const sound = Buffer.alloc(rate*2*.4);
let seed = 257;
for (let i=0;i<sound.length/2;i++) {
    const t = i/rate;
    seed = (1664525*seed+1013904223)>>>0;
    const tap = Math.sin(2*Math.PI*173*t)+.5*Math.sin(2*Math.PI*412*t);
    const sample = 5100*tap*Math.exp(-t*36)+9200*(seed/2147483648-1)*Math.exp(-t*120);
    sound.writeInt16LE(Math.round(sample),i*2);
}
writeFileSync(folder+'snap.pcm',sound);
graph.push('[2:a]adelay='+Math.round((start+1.25)*1000)+'[snap]',
    '[0:a][snap]amix=inputs=2:duration=first:dropout_transition=0,volume=2[mix]');
ff('-i',root+'archive/'+baseline+'.mp4','-framerate',String(fps),'-i',folder+'%05d.jpg',
    '-f','s16le','-ar',String(rate),'-ac','1','-i',folder+'snap.pcm','-filter_complex',graph.join(';'),
    '-map','[screen]','-map','[mix]','-threads','4','-preset','veryfast','-crf','16',
    '-movflags','+faststart',output+'.mp4');
const hypothesis = 'Can the audience see the lone dissent and the target’s realization before the count is read?';
writeFileSync(output+'.json',JSON.stringify({...film,baseline,hypothesis,
    voteShot:{start,end,votes,fps,staged:true,refs:[257,258,259,260,261,262]}},null,2));
registerCuts(film.source,read(root+'cycles/'+baseline+'/report').references,film.cues.length,film.clock,
    {[id]:hypothesis},'Staged 3D vote and local sound effect. Public discussion with synthetic voices.');
