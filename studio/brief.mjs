import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { researchDesk } from '../src/scripts/studio-desk.ts';
import { probeSession } from '../src/scripts/studio-capabilities.ts';

// Read completed evidence directly so a lab can research while the player is offline.
const directory = 'exports/studio/cycles';
const cycles = [];
for (const id of readdirSync(directory)) {
    if (!/^[a-z0-9-]+$/.test(id)) continue;
    for (const stage of ['report', 'failed', 'intent']) {
        const file = join(directory, id, stage + '.json');
        if (!existsSync(file)) continue;
        const trial = JSON.parse(readFileSync(file, 'utf8'));
        const review = join(directory, id, 'independent.json');
        if (stage === 'report' && existsSync(review)) {
            try {
                const record = JSON.parse(readFileSync(review, 'utf8'));
                if (record.productionPath === 'exports/studio/' + trial.asset + '.mp4') trial.review = record;
            } catch {
                // Reviewer may still be writing.
            }
        }
        cycles.push({ ...trial, stage });
        break;
    }
}
const newest = cycles.filter(c=>c.stage==='report' && /^[a-z]+\/[a-z0-9-]+$/.test(c.asset))
    .sort((a,b)=>b.finished.localeCompare(a.finished))[0];
const clip = newest?.asset ?? 'pilot/thief';
const capabilities = probeSession('exports/studio/'+clip+'.mp4');
console.log(JSON.stringify({capabilities,...researchDesk(cycles)}, null, 2));
