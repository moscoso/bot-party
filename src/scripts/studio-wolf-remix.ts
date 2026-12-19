import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { registerCuts } from './studio-register-cuts.ts';

const root = 'exports/studio/';
const read = (file:string) => JSON.parse(readFileSync(file+'.json','utf8'));
const project = 'retake-7d7230860b92fc4a';
const folder = root+project+'/';
const {baseline,lines,hypothesis} = read(folder+'trial');
const {takes} = read(folder+'takes');
const film = read(root+'archive/'+baseline);
const selection = process.argv[2];
assert(/^[012]{4}$/.test(selection), 'Provide one digit per host cue. 0 retains the original, 1 and 2 select takes.');
const reprise = process.argv.includes('--reprise');
const id = 'wolf-host-'+selection+(reprise ? '-reprise' : '');
const output = root+'archive/'+id;
const inputs = ['-i',root+'archive/'+baseline+'.mp4'];
const graph:string[] = [];
const replacements:string[] = [];
const silences:string[] = [];
for (const [position,index] of lines.entries()) {
    const choice = Number(selection[position]);
    if (!choice) continue;
    const cue = film.cues[index];
    const take = takes[(choice-1)*lines.length+position];
    assert.equal(cue.role,'Host');
    assert.equal(cue.text,take.text);
    const speed = Math.max(reprise && index===9 ? .86 : 1,take.duration/(cue.end-cue.start-.18));
    assert(speed<=1.25,'Performance too long for the fixed shot');
    const label = 'voice'+index;
    const input = replacements.length+1;
    let file = folder+take.file;
    if (reprise && index===18) {
        assert.equal(choice,1);
        const opener = root+'retake-7b9a70ff89c3fe0b/'+film.cues[0].file;
        const composite = folder+'reprise.wav';
        ff('-i',opener,'-i',file,'-filter_complex',
            '[0:a]atrim=start=4.06,asetpts=PTS-STARTPTS,afade=t=in:d=0.008,apad,atrim=duration=0.8[word];'+
            '[1:a]atrim=start=0.8,asetpts=PTS-STARTPTS[line];[word][line]concat=n=2:v=0:a=1[host]',
            '-map','[host]',composite);
        file = composite;
        cue.splice = {source:opener,from:4.06,until:.8,tail:take.file};
    }
    inputs.push('-i',file);
    graph.push('['+input+':a]aresample=44100,atempo='+speed+',adelay='+Math.round(cue.start*1000)+'['+label+']');
    replacements.push('['+label+']');
    silences.push('between(t,'+cue.start+','+(cue.end-.08)+')');
    Object.assign(cue,{originalFile:cue.file,file:file.slice(folder.length),project,speed,duration:take.duration/speed});
}
assert(replacements.length>0);
// Replace only host windows. Restore the original deal sound under the new host.
graph.push("[0:a]volume=0:enable='"+silences.join('+')+"'[base]");
if (selection[0]!=='0') {
    const input = replacements.length+1;
    inputs.push('-f','s16le','-ar','44100','-ac','1','-i',root+'wolf-deal-clean/cards.pcm');
    graph.push('['+input+':a]anull[deal]');
    replacements.push('[deal]');
}
const count = replacements.length+1;
graph.push('[base]'+replacements.join('')+'amix=inputs='+count+':duration=first:dropout_transition=0,volume='+count+'[audio]');
ff(...inputs,'-filter_complex',graph.join(';'),'-map','0:v','-c:v','copy','-map','[audio]',
    '-c:a','aac','-b:a','192k','-movflags','+faststart',output+'.mp4');
writeFileSync(output+'.json',JSON.stringify({...film,baseline,hypothesis,selection},null,2));
registerCuts(film.source,read(root+'cycles/'+baseline+'/report').references,film.cues.length,film.clock,
    {[id]:hypothesis},'Host retakes over unchanged 3D footage. Original dialogue retained. Synthetic speech.');
