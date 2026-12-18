import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ff } from './studio-claims.ts';
import type { DuelGame } from './studio-duel-search.ts';

const root = 'exports/studio/';
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
// Only reuse local commentary for the exact game it describes. Clip order is
// tally first, roles second. A tie needs a single sentence after both cards turn.
const library = [
    { report: 'spoken-price', folder: 'reckoning', clips: ['7bb3ed91a6630f2c.wav'], starts: [3.15] },
    {
        report: 'alibi-cast-mix',
        folder: 'alibi',
        clips: ['7766c4b3002a998b.wav', '54398c9db1675d5e.wav'],
        starts: [0.33, 3.15],
    },
    {
        report: 'showdown-call',
        folder: 'showdown',
        clips: ['e96127895e86a24f.wav', 'eed2c48a08043736.wav'],
        starts: [0.33, 3.15],
    },
];
export function commentaryFor(game: DuelGame) {
    for (const item of library) {
        const path = root + 'cycles/' + item.report + '/report.json';
        if (!existsSync(path)) continue;
        const report = read(path);
        if (report.source !== game.id || !/^([a-z]+)\/[a-z0-9-]+$/.test(report.asset)) continue;
        const film = read(root + report.asset + '.json');
        if (film.source !== game.id) continue;
        const lines = [film.commentary].flat();
        return item.clips.map((file, i) => {
            const cue = lines.find((c) => c.file === file);
            assert(cue?.text);
            const audio = item.folder + '/' + file;
            return {
                audio,
                text: cue.text,
                delay: item.starts[i],
                from: item.report,
                hash: createHash('sha256')
                    .update(readFileSync(root + audio))
                    .digest('hex'),
            };
        });
    }
}

export function calledEdit(game: DuelGame, base: string) {
    assert(/^cross-[0-9a-f]{8}-brief$/.test(base));
    const report = read(root + 'cycles/' + base + '/report.json');
    assert.equal(report.asset, 'archive/' + base);
    const file = root + report.asset;
    assert.equal(
        createHash('sha256')
            .update(readFileSync(file + '.mp4'))
            .digest('hex'),
        report.sha256,
    );
    const film: {source:string;ballotAt:number} = read(file + '.json');
    assert.equal(film.source, game.id);
    assert(Number.isFinite(film.ballotAt)&&film.ballotAt>0);
    const clips = commentaryFor(game);
    assert(clips?.length);
    return { ...film, parentHash: report.sha256, host: clips.map((c) => ({ ...c, t: film.ballotAt + c.delay })) };
}
export function renderCalled(game: DuelGame, id: string) {
    const base = id.replace(/-called$/, '-brief');
    const edit = calledEdit(game, base);
    const file = root + 'archive/' + id;
    const filters = edit.host.map((cue, index) => {
        const delay = Math.round(cue.t * 1000);
        return '[' + (index + 1) + ':a]aformat=channel_layouts=mono,adelay=' + delay + ',apad[voice' + index + ']';
    });
    const voices = edit.host.map((_, index) => '[voice' + index + ']').join('');
    const count = edit.host.length + 1;
    filters.push(
        '[0:a]' +
            voices +
            'amix=inputs=' +
            count +
            ':duration=first:dropout_transition=0,volume=' +
            count +
            ',alimiter=limit=0.96[mix]',
    );
    ff(
        '-i',
        root + 'archive/' + base + '.mp4',
        ...edit.host.flatMap((c) => ['-i', root + c.audio]),
        '-filter_complex',
        filters.join(';'),
        '-map',
        '0:v',
        '-map',
        '[mix]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        file + '.mp4',
    );
    writeFileSync(file + '.json', JSON.stringify(edit, null, 2));
}
