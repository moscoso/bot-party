import { registerPreview } from './studio-previews.ts';
import { constants, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const root = 'exports/studio/';
for (const pair of [true, false]) {
    const folder = root + (pair ? 'witness-grin' : 'witness-turn');
    const asset = pair ? 'homework-grin' : 'homework-wide';
    const base = root + 'archive/' + (pair ? 'homework-table-faces' : 'homework-odds');
    const film = JSON.parse(readFileSync(base + '.json', 'utf8'));
    const candidate = folder + (pair ? '/duo.mp4' : '/turn.mp4');
    const archive = root + 'archive/' + asset;
    const acting = {
        start: film.insert + (pair ? 86 / 12 : 0),
        fps: 12,
        count: pair ? 34 : 120,
        mode: pair
            ? 'Staged listening reaction beside Claude-2'
            : 'Staged continuous group shot with hypothetical cards',
    };
    const sheet = JSON.stringify({ ...film, base, acting }, null, 2);
    if (existsSync(archive + '.mp4')) assert(readFileSync(candidate).equals(readFileSync(archive + '.mp4')));
    else copyFileSync(candidate, archive + '.mp4', constants.COPYFILE_EXCL);
    if (existsSync(archive + '.json')) assert.equal(readFileSync(archive + '.json', 'utf8'), sheet);
    else writeFileSync(archive + '.json', sheet, { flag: 'wx' });
    registerPreview(asset);
}
