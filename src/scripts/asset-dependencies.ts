import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

export const registry = 'exports/studio/.dependencies';

function assetPath(file: string) {
    const path = relative(process.cwd(), resolve(file)).replaceAll('\\','/');
    if (!/^(exports|data|src|public|studio|unreal|docs|tts-server)\//.test(path) ||
        /(^|\/)\.|\/node_modules\/|\.(key|pem|env)$/i.test(path) ||
        !statSync(path).isFile() || realpathSync(path) !== resolve(path)) {
        throw Error('Expected a local project asset: ' + path);
    }
    return path;
}

function fingerprint(path: string) {
    const {size,mtimeMs} = statSync(path);
    return {path,size,mtimeMs};
}

/** Persist one dependency snapshot for this version of an output. Never store command arguments or file contents. */
export function registerAsset(output: string, inputs: string[], producer?: string) {
    const path = assetPath(output);
    const dependencies = [...new Set(inputs.map(assetPath))].filter(p=>p!==path).sort().map(fingerprint);
    if (!dependencies.length) throw Error('Supply at least one existing input');
    const entry = {version:1, output:fingerprint(path), dependencies, producer:producer ? assetPath(producer) : undefined};
    const id = createHash('sha256').update(JSON.stringify(entry)).digest('hex');
    const target = registry+'/'+id+'.json';
    if (!existsSync(target)) {
        mkdirSync(registry,{recursive:true});
        const temp = target+'.'+randomUUID()+'.tmp';
        writeFileSync(temp, JSON.stringify({...entry, recordedAt:new Date().toISOString()},null,2));
        renameSync(temp,target);
    }
    return entry;
}

/** Existing renderers declare assets in adjacent edit lists. Only follow explicit fields, never free text. */
export function registerFilm(output: string, producer: string, extraInputs: string[] = []) {
    const manifest = output.replace(/\.mp4$/,'.json');
    const film = JSON.parse(readFileSync(manifest,'utf8'));
    const inputs = new Set([manifest,...extraInputs]);
    const folder = dirname(manifest);
    const project = 'exports/studio/'+film.project+'/';
    function include(...files: string[]) {
        const found = files.find(f=>f && existsSync(f) && statSync(f).isFile());
        if (found) inputs.add(found);
    }
    function game(id: unknown) {
        if (typeof id !== 'string') return;
        if (/^[a-z0-9-]+$/i.test(id)) include('data/games/'+id+'.json','exports/studio/five/'+id+'.json');
        if (/^exports\/studio\/local-play\/\d+\/game\.json$/.test(id)) include(id);
    }
    game(film.source);
    if (film.project) {
        include(project+'script.json');
        include(project+'takes.json');
    }
    for (const key of ['scenes','inputs','evidence','cues','clips','timeline','lines','replay']) {
        const list = key==='replay' ? [film.replay] : film[key];
        if (!Array.isArray(list)) continue;
        for (const cue of list) {
            if (!cue) continue;
            game(cue.source ?? cue.game);
            if (typeof cue.file === 'string' && /\.(wav|mp3|mp4|png|jpg|webm|ogg|flac)$/i.test(cue.file)) {
                include(cue.file,folder+'/'+cue.file,project+cue.file);
            } else if (typeof cue.file === 'string' && cue.file.startsWith('exports/')) {
                include(cue.file+'.mp4');
            }
            if (/^[a-f0-9]{24}$/.test(cue.id)) include('data/voice/'+cue.id+'.mp3');
        }
    }
    return registerAsset(output,[...inputs],producer);
}
