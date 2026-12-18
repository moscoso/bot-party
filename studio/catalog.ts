import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { estimateCost } from '../src/records/pricing.ts';

export const mediaPath = /^\/(pilot|gaze|duel|quiz|support|casebook|coaster|match|campaign|dissent|archive|\d{4}-\d\d-\d\d(?:-\d{13})?)\/[a-z0-9-]+\.(mp4|jpg)$/;
const gameId = /^(?:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|game-\d+|series-\d+-\d+|exports\/studio\/local-play\/\d+\/game\.json)$/i;
const pilot = '99a292c9-3a24-4520-8f8d-a72661a726e6';

// Old manifests vary. Only return explicitly selected fields to the local player.
function read(path: string) {
    try { return JSON.parse(readFileSync(path, 'utf8')) ?? {}; }
    catch { return {}; }
}
function label(value: unknown) {
    return typeof value === 'string' ? value.slice(0, 500) : '';
}
function recording(id: string, games: string) {
    const local = id.startsWith('exports/');
    const series = id.startsWith('series-') || /^game-\d{1,4}$/.test(id);
    const path = local ? id : (series ? 'exports/studio/five/' : games + '/') + id + '.json';
    const game = read(path);
    const legacy = game.gameId === id && Array.isArray(game.players);
    const valid = game.id === id && Array.isArray(game.seats);
    const cost = valid && game.usage?.byPlayer ? estimateCost(game) : null;
    return {
        id, path, name: valid ? label(game.gameName || game.gameType) : legacy ? 'Spyfall (legacy)' :
            local ? 'Local self-play' : series ? 'Last Bid' : 'Missing recording',
        date: valid ? label(game.startedAt).slice(0, 10) : '',
        models: valid ? game.seats.map((s: any) => [s.name, s.model].map(label).filter(Boolean).join(' · ')) :
            local ? [label(game.model)] : [],
        cost: cost?.tokens ? cost : null
    };
}

function codeIndex() {
    const index = new Map<string, Set<string>>();
    for (const dir of ['src/scripts', 'studio']) {
        for (const file of readdirSync(dir)) {
            if (!/\.(ts|py|mjs)$/.test(file) || /test|comparisons|catalog|guide|server/.test(file)) continue;
            const path = dir + '/' + file;
            const code = readFileSync(path, 'utf8');
            for (const match of code.matchAll(/['"`]([a-z0-9-]+)(?:\.mp4)?['"`]/g)) {
                const key = match[1];
                if (!index.has(key)) index.set(key, new Set());
                index.get(key)!.add(path + ':' + code.slice(0, match.index).split('\n').length);
            }
        }
    }
    return index;
}

function production(folder: string, id: string) {
    if (folder === 'archive') {
        if (/^word-(arena|broadcast|contact|large|reprise)$/.test(id))
            return ['studio-word-match.ts', 'studio/word-arena.py', 'studio-word-master.ts',
                ...(id === 'word-reprise' ? ['studio-word-reprise.ts'] : [])];
        if (/^(overalls-(continuous|challenge|witnesses|claims|held|table|shared)|split-(acting|court|verdict|witness))$/.test(id))
            return ['studio-overalls-stage.ts', 'studio-overalls-master.ts'];
        if (id === 'wolf-address-hold') return ['studio-wolf-reactions.ts'];
    }
    if (['pilot', 'gaze','2026-12-17'].includes(folder)) return ['studio/capture.mjs', 'studio/run.mjs'];
    if (folder === 'duel') return ['studio/duel.mjs'];
    if (id.startsWith('five-')) return ['studio-five-show.ts'];
    if (id.startsWith('discard-')) return ['studio-discard.ts', 'studio-discard-stage.ts'];
    if (id.startsWith('local-')) return ['studio-local-play.ts','studio-local-cycle.ts'];
    if (id.startsWith('tables-')) return ['studio-tables.ts'];
    return [];
}

export function catalog(root = 'exports/studio', games = 'data/games') {
    const sources = new Map<string, ReturnType<typeof recording>>();
    const code = codeIndex();
    const videos = [];
    for (const folder of readdirSync(root)) {
        if (!mediaPath.test('/' + folder + '/a.mp4') || !statSync(root + '/' + folder).isDirectory()) continue;
        const dir = root + '/' + folder + '/';
        const intent = read(dir + 'intent.json');
        for (const file of readdirSync(dir)) {
            const path = '/' + folder + '/' + file;
            if (!file.endsWith('.mp4') || !mediaPath.test(path)) continue;
            const id = file.slice(0, -4);
            const asset = folder + '/' + id;
            const manifest = dir + id + '.json';
            const film = read(manifest);
            const reportPath = root + '/cycles/' + id + '/report.json';
            const trial = read(reportPath);
            const report = trial.asset === asset ? trial : {};
            const groups = [film.scenes, film.inputs, film.evidence, film.timeline].filter(Array.isArray).flat();
            const ids = new Set<string>([film.source, report.source, ...groups.map(g => g?.source ?? g?.game)]
                .flat().filter(v => typeof v === 'string' && gameId.test(v)));
            let attribution = 'Manifest / cycle report';
            if (!ids.size) {
                attribution = 'Inferred from run';
                if (gameId.test(intent.source)) ids.add(intent.source);
                else if (['pilot','gaze','2026-12-17'].includes(folder)) ids.add(pilot);
            }
            for (const key of ids) if (!sources.has(key)) sources.set(key, recording(key, games));
            const cues = Array.isArray(film.cues) ? film.cues : film.timeline;
            // Compare ordered spoken text locally. Never send raw transcripts or private game events.
            const lines = Array.isArray(cues) ? cues.map(c => label(c?.text)).filter(Boolean) : [];
            const dialogue = lines.length && !film.replay ? createHash('sha256').update(JSON.stringify(lines)).digest('hex') : '';
            const scripts = production(folder, id).map(f => f.includes('/') ? f : 'src/scripts/' + f);
            const mode = label(film.mode);
            const tags = [folder, ...id.split('-').filter(x => /^[a-z]{3,}$/.test(x)),
                ...['3D','2D','host','cached','synthetic','commentary','replay'].filter(t => mode.toLowerCase().includes(t.toLowerCase())),
                ids.size > 1 ? 'compilation' : !ids.size ? 'unlinked' : attribution.startsWith('Inferred') ? 'inferred' : 'linked'];
            videos.push({
                path, id, tags: [...new Set(tags)], modified: statSync(dir + file).mtime.toISOString(),
                games: [...ids].map(key => sources.get(key)!), attribution, dialogue, lines: lines.length,
                audio: label(report.audioHash), mode, question: label(report.hypothesis || film.hypothesis),
                limitations: label(report.limitations), fps: Number(film.fps) || null,
                cost: typeof report.costUSD === 'number' ? report.costUSD : null,
                imported: report.probe === 'matched-import-v1',
                scripts, mentions: [...(code.get(id) ?? [])].filter(s => !scripts.includes(s.split(':')[0])).slice(0, 8),
                files: [existsSync(manifest) ? manifest : '', report.asset ? reportPath : ''].filter(Boolean)
            });
        }
    }
    // Only infer a family when every directly documented sibling points to the same game.
    for (const cut of videos) {
        if (cut.games.length) continue;
        const family = cut.id.match(/^(five-series-\d+|midway-\d+|discard|alibi|showdown|beach|second|office|orbit|cover)-/)?.[1];
        if (!family) continue;
        const siblings = videos.filter(v=>v.id.startsWith(family+'-') && v.attribution==='Manifest / cycle report');
        const ids = new Set(siblings.flatMap(v=>v.games.map(g=>g.id)));
        if (ids.size !== 1) continue;
        cut.games = [sources.get([...ids][0])!];
        cut.attribution = 'Inferred from '+family+' variants';
        cut.tags = cut.tags.filter(tag=>tag!=='unlinked').concat('inferred');
    }
    return videos.sort((a,b) => b.modified.localeCompare(a.modified));
}
