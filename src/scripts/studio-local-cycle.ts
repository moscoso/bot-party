import { callbackCall } from './studio-winning-clue.ts';
import { selectLocalStory, verifyLocalStory } from './studio-local-selection.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { registerCuts } from './studio-register-cuts.ts';

const seed = Number(process.argv[2]);
if (!Number.isSafeInteger(seed) || seed <= 0) throw Error('Supply a positive integer seed');
const root = 'exports/studio/';
const directory = root + 'local-play/' + seed + '/';
const lock = root + 'worker.lock';
const cancelled = () => existsSync(root + 'STOP');
const read = (file:string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file:string) => createHash('sha256').update(readFileSync(file)).digest('hex');
function run(script:string, flags:string[] = []) {
    if (cancelled()) throw Error('Studio stopped');
    // The canvas renderer sends draw.toString() to Chrome. Keep transpiler helpers out of it.
    const loader = script === 'payoff' ? [] : ['--import', 'tsx'];
    execFileSync(process.execPath, [...loader, 'src/scripts/studio-' + script + '.ts', String(seed), ...flags],
        {windowsHide:true, timeout:300000, stdio:'inherit'});
}

let eligibleForCommentary = false;
if (!existsSync(directory)) run('local-play');
if (!existsSync(directory + 'ranking.json')) throw Error('Incomplete match. Preserve the failure and choose a fresh seed.');
writeFileSync(lock, String(process.pid), {flag:'wx'});
try {
    run('audit-local');
    const ranking = read(directory + 'ranking.json');
    const selected = selectLocalStory(ranking);
    const source = directory + 'game.json';
    const decision = {seed, selector:ranking.selector, delayedSelector:ranking.delayedSelector,
        gameHash:hash(source), selected:selected ?? null, policy:'delayed-or-three-v1'};
    const log = directory + 'production.json';
    if (existsSync(log) && read(log).gameHash !== decision.gameHash) throw Error('Replay changed');
    const save = (state:string, media?:string) => writeFileSync(log, JSON.stringify({
        ...decision, state, media, finished:new Date().toISOString(),
    },null,2));
    if (!selected) {
        save('abstained');
        console.log('No qualifying story');
    } else {
        const id = 'local-' + seed + '-story';
        const asset = root + 'archive/' + id;
        const report = root + 'cycles/' + id + '/report.json';
        if (!existsSync(report)) {
            save('selected');
            run('payoff',['--echo']);
        }
        const film = read(asset + '.json');
        verifyLocalStory(selected,film,source);
        registerCuts(source, film.scenes.map((scene:{seq:number}) => scene.seq), 0, film.clock,
            {[id]:film.hypothesis}, 'Offline Qwen self-play. One guess per turn. Score graphics and tones only.');
        eligibleForCommentary = Boolean(callbackCall(film.scenes));
        save('screening',id);
        console.log('Screening ready',id);
    }
} finally {
    unlinkSync(lock);
}

if (eligibleForCommentary) {
    run('callback-voice');
    const prefix = 'local-' + seed;
    const baseline = prefix + '-callback';
    const candidate = prefix + '-recap';
    for (const id of [baseline,candidate]) {
        if (!existsSync(root+'cycles/'+id+'/report.json')) run('callback-cut',id===candidate ? ['--recap'] : []);
    }
    const cut = read(root+'archive/'+candidate+'.json');
    const film = read(root+'archive/'+prefix+'-story.json');
    const refs = film.scenes.filter((scene:{start:number}) => scene.start >= cut.start)
        .map((scene:{seq:number}) => scene.seq);
    registerCuts(film.source, refs, cut.cues.length, cut.clock, {
        [baseline]:'Can the commentary alone connect the neutral guess to the win?',
        [candidate]:'Does repeating the earlier guess during the last turn help the joke land?',
    }, 'Local Qwen word game with templated synthetic host. Selection is based on visible turns.');
}
