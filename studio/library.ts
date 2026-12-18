import { existsSync, readdirSync, readFileSync, statSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { catalog } from './catalog.ts';
import { registry } from '../src/scripts/asset-dependencies.ts';

type Cut = ReturnType<typeof catalog>[number];
interface Asset {
    path: string;
    kind: string;
    title: string;
    tags: string[];
    notes: string[];
    links: Record<string, string[]>;
    cues?: {start:number|null, role:string, line:string, audio:string}[];
    cut?: Cut;
}
const tagFile = process.argv.includes('--test-library') ? 'exports/studio/.test-tags-'+process.pid+'.json' : 'exports/studio/library-tags.json';
function json(file: string) {
    try { return JSON.parse(readFileSync(file,'utf8')) ?? {}; }
    catch { return {}; }
}
function safeText(value: unknown) {
    return typeof value === 'string' ? value.slice(0, 750) : '';
}
export const formats: Record<string,string> = {
    mp4:'video/mp4', webm:'video/webm', mp3:'audio/mpeg', wav:'audio/wav', ogg:'audio/ogg',
    flac:'audio/flac', png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', gif:'image/gif'
};
export function format(path: string) {
    return formats[path.split('.').pop()!.toLowerCase()];
}
function kindOf(path: string) {
    if (format(path)) return format(path).split('/')[0];
    if (/\.(pcm|f32)$/i.test(path)) return 'raw audio';
    if (/\.(ts|mjs|js|py|html|css|usf|hlsl)$/i.test(path)) return 'code';
    if (/\.(uasset|blend|glb|fbx|uproject)$/i.test(path)) return '3D';
    if (/\.(md|ass|srt|vtt)$/i.test(path)) return 'document';
    if (!path.endsWith('.json')) return '';
    if (/^(data\/games\/|exports\/studio\/(local-play\/\d+\/game|five\/series-\d+-\d+)\.json)/.test(path)) return 'game';
    return 'metadata';
}

function* files(dir: string): Generator<string> {
    if (!existsSync(dir)) return;
    for (const item of readdirSync(dir,{withFileTypes:true})) {
        if (/^(\.|node_modules$|__pycache__$|Intermediate$|Saved$|DerivedDataCache$)/.test(item.name) || item.isSymbolicLink()) continue;
        const path = dir + '/' + item.name;
        if (path === tagFile) continue;
        if (item.isDirectory()) yield* files(path);
        else if (item.isFile()) yield path;
    }
}

export function buildLibrary() {
    const assets = new Map<string,Asset>();
    const tags = json(tagFile);
    const frames = new Map<string,string[]>();
    const hashes = new Map<string,string[]>();
    const audioNames = new Map<string,string[]>();
    const spoken = new Map<string,string[]>();
    const profiles = new Map<string,string>();
    function remember(index: Map<string,string[]>, key:string, path:string) {
        if (!key) return;
        if (!index.has(key)) index.set(key,[]);
        index.get(key)!.push(path);
    }
    function add(path:string, kind:string) {
        const item: Asset = { path, kind, title:path.split('/').pop()!, tags:tags[path] ?? [], notes:[], links:{} };
        assets.set(path,item);
        return item;
    }
    function link(from:string, to:string, relation:string, reverse:string) {
        const a = assets.get(from), b = assets.get(to);
        if (!a || !b || a === b) return;
        const left = a.links[relation] ??= [], right = b.links[reverse] ??= [];
        if (!left.includes(to)) left.push(to);
        if (!right.includes(from)) right.push(from);
    }
    function voiceProfile(provider:string, voice:string) {
        const key = 'voices/'+provider+'/'+voice;
        if (!profiles.has(key)) {
            const profile = add(key,'voice profile');
            profile.title = voice+' · '+provider;
            profiles.set(key,key);
        }
        return key;
    }
    for (const root of ['exports','data','studio','src','public','unreal','docs','tts-server']) {
        for (const path of files(root)) {
            const kind = kindOf(path);
            if (!kind) continue;
            if (kind === 'image' && /\d{4,}\.jpg$/i.test(path)) {
                const key = path.replace(/\d+\.jpg$/i,'#.jpg');
                if (!frames.has(key)) frames.set(key,[]);
                frames.get(key)!.push(path);
                continue;
            }
            const item = add(path, kind);
            if (kind === 'game') {
                const game = json(path);
                item.title = [safeText(game.gameName) || (game.gameId ? 'Spyfall' : 'Local game'), item.title].join(' · ');
            }
            if (kind === 'audio' && statSync(path).size < 32_000_000) {
                const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
                if (!hashes.has(hash)) hashes.set(hash,[]);
                hashes.get(hash)!.push(path);
            }
        }
    }
    for (const [key, group] of frames) {
        const first = add(group[0], 'image');
        first.title = key.split('/').pop() + ' · ' + group.length + ' frames';
        first.notes.push('Frame sequence · ' + key);
    }
    for (const group of hashes.values()) {
        for (const a of group) for (const b of group) if (a < b) link(a,b,'Identical audio files','Identical audio files');
    }
    for (const item of assets.values()) {
        const path = item.path;
        const folder = dirname(path).replaceAll('\\','/');
        const sidecar = path.replace(/\.[^.]+$/,'.json');
        if (item.kind==='game' || path.endsWith('/replay.json')) {
            const record = json(path);
            const exported = item.kind!=='game';
            const id = record.sourceGameId ?? folder.match(/([a-f0-9]{8}-[a-f0-9-]{27})$/i)?.[1];
            const game = exported ? 'data/games/'+id+'.json' : path;
            if (exported) link(game,path,'Replay exports','Original recording');
            for (const line of Object.values(record.voice?.lines ?? {}) as {clipId:string}[]) {
                if (!/^[a-f0-9]{24}$/.test(line?.clipId)) continue;
                const cached = 'data/voice/'+line.clipId+'.mp3';
                if (!exported) link(game,cached,'Game voice track','Game tracks');
                else {
                    const copy = folder+'/audio/'+line.clipId+'.mp3';
                    link(path,copy,'Exported audio','Replay exports');
                    for (const audio of [cached,copy]) link(game,audio,'Exported track','Exported for game');
                }
            }
        }
        if (['video','audio','image'].includes(item.kind)) link(path,sidecar,'Metadata','Media');
        if (item.kind === 'audio') {
            remember(audioNames,item.title,path);
            const data = json(sidecar);
            const session = json(folder + '/takes.json');
            const take = session.takes?.find?.((t:any) => t.file === item.title || t.file === path);
            const info = take ?? data;
            const sample = folder==='data/content/voices';
            const voice = safeText(sample ? data.id : info.voice);
            const preset = take && session.revision === '0c0e3051f131929182e2c023b9537f8b1c68adfe';
            const provider = safeText(info.provider) || (take && safeText(session.provider)) || (preset && 'qwen') ||
                (sample || /^qwen/i.test(info.model) ? 'qwen' : /^eleven/i.test(info.model) ? 'elevenlabs' : 'unspecified');
            if (voice) {
                const key = voiceProfile(provider,voice);
                if (sample) {
                    link(key,path,'Reference sample','Voice profile');
                    link(key,sidecar,'Profile settings','Voice profile');
                } else link(path,key,'Voice profile','Recordings made with voice');
            }
            remember(spoken,safeText(info.text),path);
            item.notes.push(...[info.role,info.voice,info.model,info.text,info.transcript,info.description,info.instruction].map(safeText).filter(Boolean));
            if (data.name) item.title = safeText(data.name) + ' · ' + item.title;
            if (take) {
                link(path,folder+'/takes.json','Recording session','Takes');
                link(path,session.script ?? folder+'/script.json','Voice script','Generated takes');
                link(path,session.producer ?? (preset ? 'studio/perform.py' : ''),'Voice producer','Generated takes');
                if (session.model) item.notes.push(safeText(session.model));
            }
        }
        if (item.kind === 'code' && /\.(ts|js|mjs)$/.test(path)) {
            for (const m of readFileSync(path,'utf8').matchAll(/(?:from\s+|import\s*\()['"](\.[^'"]+)['"]/g)) {
                const parts = (folder+'/'+m[1]).split('/');
                const out:string[] = [];
                for (const p of parts) {
                    if (p === '..') out.pop();
                    else if (p !== '.') out.push(p);
                }
                const base = out.join('/');
                for (const suffix of ['', '.ts', '/index.ts']) link(path,base+suffix,'Imports','Imported by');
            }
        }
    }
    const cuts = new Map(catalog().map(cut=>['exports/studio'+cut.path,cut]));
    for (const item of assets.values()) {
        if (item.kind!=='video') continue;
        const path = item.path;
        const cut = cuts.get(path);
        const manifest = path.replace(/\.[^.]+$/,'.json');
        const film = json(manifest);
        if (cut) {
            item.cut = cut;
            for (const game of cut.games) link(path,game.path,'Recordings',cut.attribution.startsWith('Inferred')?'Inferred videos':'Videos');
            for (const file of cut.files) link(path,file,'Metadata','Media');
            for (const script of cut.scripts) link(path,script,'Production code','Productions');
            for (const ref of cut.mentions) link(path,ref.split(':')[0],'Name appears in','Names mentioned');
        } else {
            for (const source of [film.source,'data/games/'+film.source+'.json']) {
                if (assets.get(source)?.kind==='game') link(path,source,'Recordings','Videos');
            }
        }
        if (typeof film.project === 'string') {
            for (const file of ['takes.json','script.json']) link(path,'exports/studio/'+film.project+'/'+file,'Voice project','Cuts');
        }
        const cues = film.cues ?? film.timeline ?? film.clips ?? film.lines;
        for (const cue of [...(Array.isArray(cues) ? cues : []),film.replay].filter(Boolean)) {
            const name = safeText(cue.file).replaceAll('\\','/');
            const paths = [name,dirname(path).replaceAll('\\','/')+'/'+name, 'exports/studio/'+film.project+'/'+name,
                'data/voice/'+cue.id+'.mp3','data/voice/'+cue.id+'.wav'];
            const direct = paths.find(p=>assets.get(p)?.kind === 'audio');
            const matches = audioNames.get(name) ?? [];
            const audio = direct || (matches.length===1 ? matches[0] : '');
            const line = safeText(cue.text ?? cue.caption);
            const role = safeText(cue.role ?? cue.speaker);
            const start = cue.start ?? cue.t ?? cue.at;
            if (line || audio) {
                item.cues ??= [];
                item.cues.push({start:typeof start==='number' ? start : null, role, line, audio});
            }
            if (!audio) {
                if (line.length >= 15) for (const match of spoken.get(line) ?? [])
                    link(path,match,'Same line · possible takes','Same line in');
                continue;
            }
            if (direct) link(path,audio,'Audio cues','Used in');
            else link(path,audio,'Unique filename matches','Matched by filename');
            const clip = assets.get(audio)!;
            if (!clip.notes.length) clip.notes.push(...[cue.role,cue.speaker,cue.text].map(safeText).filter(Boolean));
            if (direct) for (const copy of clip.links['Identical audio files'] ?? []) link(path,copy,'Matching audio copies','Same bytes used in');
        }
    }
    // Saved dependencies are stronger evidence than a filename or text match.
    const unchanged = (ref:{path:string,size:number,mtimeMs:number}) => {
        if (!assets.has(ref?.path)) return false;
        const stat = statSync(ref.path);
        return stat.size===ref.size && stat.mtimeMs===ref.mtimeMs;
    };
    if (existsSync(registry)) for (const name of readdirSync(registry)) {
        if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
        const entry = json(registry+'/'+name);
        const asset = assets.get(entry.output?.path);
        if (!asset || !Array.isArray(entry.dependencies)) continue;
        if (!unchanged(entry.output)) {
            if (!asset.notes.includes('Earlier registration exists for a different file version.'))
                asset.notes.push('Earlier registration exists for a different file version.');
            continue;
        }
        link(asset.path,entry.producer,'Registered by','Registered outputs');
        for (const ref of entry.dependencies) {
            if (unchanged(ref)) link(asset.path,ref.path,'Registered inputs','Used by');
            else if (assets.has(ref?.path)) link(asset.path,ref.path,'Input has changed','Earlier version used by');
            else asset.notes.push('Missing input · '+safeText(ref?.path));
        }
    }
    for (const item of assets.values()) {
        if (item.kind==='video') {
            for (const input of item.links['Registered inputs'] ?? []) {
                if (assets.get(input)?.kind==='game') link(item.path,input,'Recordings','Videos');
                if (assets.get(input)?.kind==='audio') link(item.path,input,'Audio cues','Used in');
            }
            const audio = new Set([...(item.links['Audio cues']??[]),...(item.links['Registered inputs']??[])
                .filter(p=>assets.get(p)?.kind==='audio')]);
            for (const clip of audio) {
                for (const game of item.links.Recordings ?? []) {
                    if (item.links.Recordings?.length===1 && !item.cut?.attribution.startsWith('Inferred'))
                        link(game,clip,'Audio in edits','Heard in game edits');
                }
                for (const profile of assets.get(clip)?.links['Voice profile'] ?? [])
                    link(item.path,profile,'Voices','Videos using voice');
            }
        }
        if (item.kind==='audio') {
            for (const profile of item.links['Voice profile'] ?? []) {
                for (const sample of assets.get(profile)?.links['Reference sample'] ?? [])
                    link(item.path,sample,'Voice sample','Clips with this voice ID');
            }
        }
    }
    for (const item of assets.values()) {
        if (item.kind!=='game') continue;
        for (const relation of ['Game voice track','Exported track','Audio in edits']) {
            for (const audio of item.links[relation] ?? []) {
                for (const profile of assets.get(audio)?.links['Voice profile'] ?? [])
                    link(item.path,profile,'Voices','Games and edits');
            }
        }
    }
    return assets;
}

export function saveTags(asset: Asset, tags: unknown) {
    if (!Array.isArray(tags) || tags.length > 32 || tags.some(t=>typeof t !== 'string' || t.length > 60)) throw Error('Invalid tags');
    const data = existsSync(tagFile) ? JSON.parse(readFileSync(tagFile,'utf8')) : {};
    const clean = [...new Set(tags.map(t=>t.trim()).filter(Boolean))];
    data[asset.path] = clean;
    writeFileSync(tagFile+'.tmp',JSON.stringify(data,null,2));
    renameSync(tagFile+'.tmp',tagFile);
    asset.tags = clean;
}

export function localPath(asset: Asset) {
    const file = resolve(asset.path);
    if (realpathSync(file) !== file) throw Error('Unexpected link');
    return file;
}

// Only display recorded event fields. Do not expose model prompts, credentials or raw request logs.
export function events(asset: Asset) {
    if (asset.kind !== 'game') throw Error('Not a recording');
    const game = json(localPath(asset));
    const rows = game.events ?? game.turns ?? [];
    return rows.map((event:any,index:number) => {
        const fields:Record<string,unknown> = {};
        for (const key of ['playerId','targetId','word','team','vote','choice','summary','text','question','answer','role','clue','action','card']) {
            const value = (event.data ?? event)[key];
            if (typeof value === 'string' || typeof value === 'number') fields[key] = value;
        }
        return {seq:event.seq ?? index, type:safeText(event.type), scope:safeText(event.visibility?.scope) || 'unspecified',
            text:safeText(event.text), fields};
    });
}
