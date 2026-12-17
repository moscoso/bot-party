import { screeningEvidence } from '../src/scripts/studio-reviews.ts';
import { comparisons } from '../src/scripts/studio-comparisons.ts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { researchDesk } from '../src/scripts/studio-desk.ts';
import { probeSession } from '../src/scripts/studio-capabilities.ts';
import { execFileSync } from 'node:child_process';

// Read completed evidence directly so a lab can research while the player is offline.
const directory = 'exports/studio/cycles';
const cycles = [];
for (const id of readdirSync(directory)) {
    if (!/^[a-z0-9-]+$/.test(id)) continue;
    for (const stage of ['report', 'failed', 'intent']) {
        const file = join(directory, id, stage + '.json');
        if (!existsSync(file)) continue;
        const trial = JSON.parse(readFileSync(file, 'utf8'));
        if (stage === "report") Object.assign(trial, screeningEvidence(join(directory, id), trial));
        cycles.push({ ...trial, stage });
        break;
    }
}
const newest = cycles.filter(c=>c.stage==='report' && /^[a-z]+\/[a-z0-9-]+$/.test(c.asset))
    .sort((a,b)=>b.finished.localeCompare(a.finished))[0];
const clip = newest?.asset ?? 'pilot/thief';
const capabilities = probeSession('exports/studio/'+clip+'.mp4');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', windowsHide: true }).trim();
const workspace = {
    utc: new Date().toISOString(),
    cwd: process.cwd(),
    revision: git('rev-parse', 'HEAD'),
    dirty: Boolean(git('status', '--porcelain')),
    latestFilm: clip,
    finished: newest?.finished,
};
const notes = 'exports/studio/feedback.jsonl';
const instructions = existsSync(notes) ? readFileSync(notes, 'utf8').split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line)).filter(note => note.kind === 'Instruction')
    .map(({at,note}) => ({at,note})) : [];
console.log(JSON.stringify({workspace,instructions,capabilities,...researchDesk(cycles),comparisons:comparisons()}, null, 2));
