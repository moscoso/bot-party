import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { registerCuts } from './studio-register-cuts.ts';

const root = 'exports/studio/';
const baseline = 'wolf-table-roles';
const earlyRules = process.argv.includes('--early-rules');
const id = earlyRules ? 'wolf-table-stakes' : 'wolf-table-deal';
const folder = root+'wolf-deal-clean/';
const original = root+'archive/'+baseline;
const output = root+'archive/'+id;
const read = (file:string) => JSON.parse(readFileSync(file+'.json','utf8'));
const film = read(original);
const {landings,fps} = read(folder+'frames');
const references = read(root+'cycles/'+baseline+'/report').references;
interface Cue { start:number; end:number; role:string; text:string }
const cues:Cue[] = film.cues;
assert.equal(cues[3].role,'Host');
assert.equal(cues[4].role,'Host');
// The voting explanation follows the closing arguments. The two-round
// announcement is replaced by a visual cue just before discussion starts.
const ranges = earlyRules ? [[0,4],[5,cues.length]] : [[0,3],[5,16],[3,4],[16,cues.length]];
const graph:string[] = [];
let clock = 0;
const revised:Cue[] = [];
const tips:string[] = [];
const edits = ranges.map(([first,after],index) => {
    const start = cues[first].start;
    const end = cues[after]?.start ?? film.clock;
    const offset = clock-start;
    const clip = {start,end,at:clock};
    for (let n=first;n<after;n++) {
        const cue = cues[n];
        revised.push({...cue,start:cue.start+offset,end:cue.end+offset});
        tips.push(n===2 ? 'TWO ROUNDS     /     VOTE TO CATCH A WOLF     /     FINAL CARD DECIDES YOUR TEAM' : film.tips[n]);
    }
    clock += end-start;
    graph.push('[0:v]trim=start='+start+':end='+end+',setpts=PTS-STARTPTS[v'+index+']');
    graph.push('[0:a]atrim=start='+start+':end='+end+',asetpts=PTS-STARTPTS[a'+index+']');
    return clip;
});
assert.deepEqual(revised.filter(c=>c.role!=='Host').map(c=>c.text),cues.filter(c=>c.role!=='Host').map(c=>c.text));
graph.push(edits.map((_,i)=>'[v'+i+'][a'+i+']').join('')+
    'concat=n='+edits.length+':v=1:a=1[match][voices]');
graph.push('[1:v]scale=960:440,setsar=1,fps=24[deal]');
graph.push("[match][deal]overlay=y=36:eof_action=pass:enable='lt(t,11.78)'[dealt]");
graph.push("[dealt]drawbox=x=0:y=0:w=960:h=36:color=0x080f20:t=fill:enable='between(t,11.78,16.7)',"+
    "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='"+tips[2]+
    "':fontsize=18:fontcolor=0xffd692:x=(w-tw)/2:y=7:enable='between(t,11.78,16.7)',fps=24[screen]");

// A short paper slide and a quieter table impact for each card landing.
const rate = 44100;
const sound = Buffer.alloc(rate*12*2);
let random = 75581;
for (const time of landings) {
    let last = 0;
    for (let i=0;i<rate*.26;i++) {
        random = (1664525*random+1013904223) >>> 0;
        const noise = random/2147483648-1;
        const t = i/rate-.16;
        const slide = (noise-last)*610*Math.exp(-((t+.046)**2)/.0018);
        const tap = t<0 ? 0 : (3400*Math.sin(2*Math.PI*238*t)+noise*1600)*Math.exp(-t*71);
        sound.writeInt16LE(Math.round(slide+tap),2*(Math.round((time-.16)*rate)+i));
        last = noise;
    }
}
writeFileSync(folder+'cards.pcm',sound);
graph.push('[voices][2:a]amix=inputs=2:duration=first:dropout_transition=0,volume=2,alimiter=limit=0.94[mix]');
ff('-i',original+'.mp4','-framerate',String(fps),'-i',folder+'%05d.jpg',
    '-f','s16le','-ar',String(rate),'-ac','1','-i',folder+'cards.pcm',
    '-filter_complex',graph.join(';'),'-map','[screen]','-map','[mix]','-t',String(clock),
    '-threads','4','-preset','veryfast','-crf','16','-movflags','+faststart',output+'.mp4');
const hypothesis = earlyRules ? 'Does teaching the vote early preserve the momentum of the final accusation?' :
    'Can a physical deal and voting rules at the ballot get newcomers into the argument sooner?';
writeFileSync(output+'.json',JSON.stringify({...film,clock,baseline,edits,cues:revised,tips,hypothesis,
    deal:{fps,landings},omissions:film.omissions+' Round count moved to text.'+
        (earlyRules ? '' : ' Host voting rule moved before ballot.')},null,2));
registerCuts(film.source,references,revised.length,clock,{[id]:hypothesis},
    '3D preview at 12 fps for the deal and 6 fps thereafter. Synthetic voices and sound effects.');
