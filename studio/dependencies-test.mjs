import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,dirname } from 'node:path';
import { registerAsset, registerFilm, registry } from '../src/scripts/asset-dependencies.ts';
import { buildLibrary } from './library.ts';

// Use an isolated miniature repo. No renderers or paid services are involved.
const root = mkdtempSync(join(tmpdir(),'bot-party-links-'));
process.chdir(root);
function fixture(path,value='fixture') {
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,typeof value==='string' ? value : JSON.stringify(value));
    return path;
}
const gameId='01234567-0000-0000-0000-000000000000';
const clipId='0123456789abcdef01234567';
const track=fixture('data/voice/'+clipId+'.mp3');
fixture('data/voice/'+clipId+'.json',{voice:'captain',provider:'qwen'});
const sample=fixture('data/content/voices/captain.wav','sample');
fixture('data/content/voices/captain.json',{id:'captain'});
const game=fixture('data/games/'+gameId+'.json',{id:gameId,seats:[],voice:{lines:{1:{clipId}}}});
const producer=fixture('src/scripts/example.ts');
const art=fixture('studio/background.png');
const film=fixture('exports/studio/archive/example.mp4');
const host=fixture('exports/studio/speech/host.wav','host');
fixture('exports/studio/speech/takes.json',{provider:'qwen',takes:[{file:'host.wav',voice:'ryan'}]});
fixture('exports/studio/archive/example.json',{source:gameId,project:'speech',cues:[{file:'host.wav'}]});
registerFilm(film,producer,[art]);
registerFilm(film,producer,[art]);
assert.equal(readdirSync(registry).length,1);
const other=fixture('exports/studio/draft/new.mp4');
registerAsset(other,[host,game],producer);
assert.throws(()=>registerAsset(film,['.env']));
let library=buildLibrary();
function check(from,relation,to) {
    assert.ok(library.get(from)?.links[relation]?.includes(to),from+' / '+relation+' / '+to);
}
check(game,'Game voice track',track);
check(track,'Game tracks',game);
check(sample,'Clips with this voice ID',track);
check(track,'Voice sample',sample);
check(game,'Audio in edits',host);
check(host,'Heard in game edits',game);
check(host,'Used in',other);
check(other,'Voices','voices/qwen/ryan');
check('voices/qwen/ryan','Videos using voice',film);
check(film,'Registered inputs',art);
check(art,'Used by',film);
check(producer,'Registered outputs',film);
check(film,'Registered inputs',host);
assert.ok(!library.get(host).links['Game tracks']);
fixture(art,'replacement image');
library=buildLibrary();
check(film,'Input has changed',art);
assert.ok(!library.get(art).links['Used by']);
console.log('Game, voice, edit, reuse, version and registration checks passed.');
