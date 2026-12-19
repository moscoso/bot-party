import { expect, it } from 'vitest';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { comparisons, playbackWindows, prioritizePairs, validVote } from './studio-comparisons';

it('prioritizes a listening comparison while preserving the reverse-order slot', () => {
    const silent = { ids: ['swap-example'], votes: [] };
    const audible = { ids: ['opening-example'], votes: [], requiresAudio: true };
    expect(prioritizePairs([silent, audible], 'new')[0]).toBe(audible);
    const first = { ...silent, votes: [{ session: 'one', priorExposure: false }] };
    const second = { ...audible, votes: [{ session: 'two', priorExposure: true }] };
    expect(prioritizePairs([audible, first, second], 'new')[0]).toBe(first);
});

it('covers long comparisons without holes and keeps fractional starts', () => {
    expect(playbackWindows(32, 21)).toEqual([
        { start: 32, end: 39 }, { start: 39, end: 46 }, { start: 46, end: 53 },
    ]);
    expect(playbackWindows(38.8, 9)).toEqual([{ start: 38.8, end: 47.8 }]);
});

it('keeps the anonymous sheet order stable until submission and reverses only in a fresh session', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'screen-cli-'));
    const root = join(cwd, 'exports/studio');
    const run = (...args: string[]) =>
        execFileSync(process.execPath, ['src/scripts/studio-comparisons.ts', ...args], {
            cwd,
            encoding: 'utf8',
            stdio: 'pipe',
        });
    const session = '20261217T010000Z';
    const fresh = '20261217T020000Z';
    try {
        mkdirSync(join(cwd, 'src/scripts'), { recursive: true });
        for (const script of ['comparisons', 'reviews', 'screen', 'featured', 'screening-order', 'screening-wave']) {
            const file = 'src/scripts/studio-' + script + '.ts';
            copyFileSync(file, join(cwd, file));
        }
        mkdirSync(join(root, 'match'), { recursive: true });
        for (const id of ['five-unused', 'side-stack']) {
            const dir = join(root, 'cycles', id);
            mkdirSync(dir, { recursive: true });
            const sha256 = createHash('sha256').update(id).digest('hex');
            const asset = 'match/' + id;
            writeFileSync(join(root, asset + '.mp4'), id);
            writeFileSync(join(dir, 'report.json'), JSON.stringify({ asset, sha256, seconds: 6, source: 'fixture' }));
            // Only the CLI protocol is under test. Stand in for already cached FFmpeg outputs.
            const ticket =
                'blind-' +
                createHash('sha256')
                    .update(id + ':' + sha256)
                    .digest('hex')
                    .slice(0, 20);
            const cache = join(root, 'screenings', ticket);
            mkdirSync(cache, { recursive: true });
            for (const ext of ['-pcm-v2.wav', '.jpg']) writeFileSync(join(cache, sha256.slice(0, 12) + '-0-5' + ext), id);
        }
        const first = JSON.parse(run('--next', session));
        const watch = () => JSON.parse(execFileSync(process.execPath,
            ['src/scripts/studio-screen.ts', first.A.split(/[\\/]/).at(-2), '--watch'],
            { cwd, encoding: 'utf8', stdio: 'pipe' }));
        const movie = watch();
        expect(movie.path).toMatch(/blind-[a-f0-9]+[\\/]screening\.mp4$/);
        expect(watch()).toEqual(movie);
        expect(first.playback.A).toBe(movie.path);
        const intact = readFileSync(movie.path);
        writeFileSync(movie.path, 'corrupted screening copy');
        expect(watch).toThrow();
        // The pair now includes the film as well as the sheet. Never hand a reviewer a stale copy.
        expect(() => run('--next', session)).toThrow(/Screening copy failed verification/);
        writeFileSync(movie.path, intact);
        expect(JSON.parse(run('--next', session))).toEqual(first);
        const note = {
            choice: 'A',
            model: 'fixture',
            observationA: 'A',
            observationB: 'B',
            timeA: 0,
            timeB: 2,
            priorExposure: false,
            recommendation: 'fixture',
            limitations: 'fixture',
        };
        writeFileSync(join(cwd, first.draft), JSON.stringify(note));
        run('--submit', session, first.token);
        expect(JSON.parse(run('--next', session))).toBeNull();
        const second = JSON.parse(run('--next', fresh));
        expect(second.A).toBe(first.B);
        expect(second.B).toBe(first.A);
        expect(second.playback.A).toBe(first.playback.B);
        expect(second.playback.B).toBe(first.playback.A);
        writeFileSync(join(cwd, second.draft), JSON.stringify({ ...note, choice: 'B' }));
        run('--submit', fresh, second.token);
        expect(comparisons(root)[0].verdict).toBe(comparisons(root)[0].votes[0].selected);
        expect(JSON.parse(run('--next', fresh))).toBeNull();
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
}, 30000);

it('compares media identities across reversed orders and invalidates stale and incomplete evidence', () => {
    const root = mkdtempSync(join(tmpdir(), 'screen-pair-'));
    const ids = ['five-unused', 'side-stack'];
    const hashes = ['a'.repeat(64), 'b'.repeat(64)];
    try {
        const save = (index: number, sha256: string) => {
            const directory = join(root, 'cycles', ids[index]);
            mkdirSync(directory, { recursive: true });
            writeFileSync(join(directory, 'report.json'), JSON.stringify({ source: 'fixture', seconds: 7, sha256 }));
        };
        hashes.forEach((hash, i) => save(i, hash));
        const { key } = comparisons(root)[0];
        const folder = join(root, 'comparisons', key);
        mkdirSync(folder, { recursive: true });
        const vote = (pass: number, choice: string, flipped: boolean, timeA = 0, priorExposure = false) => {
            writeFileSync(
                join(folder, pass + '.json'),
                JSON.stringify({
                    key,
                    session: pass ? "20261217T020000Z" : "20261217T010000Z",
                    choice,
                    flipped,
                    timeA,
                    timeB: 1,
                    model: 'fixture',
                    hashA: hashes[Number(flipped)],
                    hashB: hashes[Number(!flipped)],
                    priorExposure,
                    observationA: 'example',
                    observationB: 'example',
                    recommendation: 'example',
                    limitations: 'test only',
                }),
            );
        };
        vote(0, 'A', false);
        vote(1, 'B', false);
        expect(comparisons(root)[0].votes).toHaveLength(1);
        vote(1, 'B', true, 5);
        expect(comparisons(root)[0].verdict).toBe('pending');
        vote(1, 'A', true);
        expect(comparisons(root)[0].verdict).toBe('disagreement');
        vote(1, 'B', true);
        expect(comparisons(root)[0].verdict).toBe('five-unused');
        const file = join(folder, '1.json');
        const duplicate = { ...JSON.parse(readFileSync(file, 'utf8')), session: '20261217T010000Z' };
        writeFileSync(file, JSON.stringify(duplicate));
        expect(comparisons(root)[0].verdict).toBe('pending');
        vote(1, 'B', true, 1, true);
        expect(comparisons(root)[0].verdict).toBe('prior exposure');
        vote(0, 'neither', false);
        vote(1, 'neither', true);
        expect(comparisons(root)[0].verdict).toBe('neither');
        save(0, 'c'.repeat(64));
        expect(comparisons(root)[0].votes).toHaveLength(0);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

it('allows long orientation sheets without extending audio or mixing modes', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'screen-sheet-'));
    try {
        const root = join(cwd,'exports/studio');
        const folder = join(root,'cycles','example');
        const cache = join(root,'screenings','example');
        for (const path of [folder,cache,join(root,'archive')]) mkdirSync(path,{recursive:true});
        const sha256 = createHash('sha256').update('example').digest('hex');
        writeFileSync(join(root,'archive','example.mp4'),'example');
        writeFileSync(join(folder,'report.json'),JSON.stringify({asset:'archive/example',sha256,seconds:40}));
        const frames=join(cache,sha256.slice(0,12)+'-0-39.jpg');
        writeFileSync(frames,'cached');
        const cli=join(process.cwd(),'src/scripts/studio-screen.ts');
        const run=(...flags:string[])=>execFileSync(process.execPath,[cli,'example','0','39',...flags],{cwd,encoding:'utf8',stdio:'pipe'});
        expect(JSON.parse(run('--sheet'))).toEqual({hash:sha256,frames});
        expect(()=>run('--audio')).toThrow(/LENGTH_UP_TO_12/);
        expect(()=>run('--sheet','--audio')).toThrow(/Use --sheet alone/);
    } finally {
        rmSync(cwd,{recursive:true,force:true});
    }
});

it('reserves every third accepted pass for a fresh reverse check and falls back when ineligible', () => {
    const fresh = { ids: ['swap-grin'], votes: [] };
    const seen = { ids: ['swap-theory'], votes: [{ session: 'one', priorExposure: true }] };
    const clean = { ids: ['swap-wide'], votes: [{ session: 'two', priorExposure: false }] };
    expect(prioritizePairs([seen, fresh], 'new')[0]).toBe(fresh);
    expect(prioritizePairs([fresh, seen, clean], 'new')[0]).toBe(clean);
    expect(prioritizePairs([fresh, seen, clean], 'two')[0]).toBe(seen);
    expect(prioritizePairs([fresh, clean, clean], 'two')).toEqual([fresh]);
    const done = { ids: clean.ids, votes: [...clean.votes, ...seen.votes] };
    expect(prioritizePairs([done, fresh, clean], 'new')).toEqual([fresh, clean]);
});

it('requires both listening notes on sound-only comparisons', () => {
    const pair = { ids: ['left', 'right'] as [string, string], start: 20, duration: 9, requiresAudio: true, question: 'Sound?' };
    const vote = {
        model: 'fixture', choice: 'neither' as const, priorExposure: false, timeA: 24, timeB: 25,
        observationA: 'first', observationB: 'second', recommendation: 'retry', limitations: 'fixture',
    };
    expect(validVote(vote, pair)).toBe(false);
    const listening = { start: 20, end: 29, audioA: 'impact', audioB: '' };
    expect(validVote({ ...vote, listening }, pair)).toBe(false);
    expect(validVote({ ...vote, listening: { ...listening, audioB: 'quiet' } }, pair)).toBe(true);
});

it('resumes an audio comparison beyond the sheet limit and requires evidence for both tracks', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'screen-long-'));
    const root = join(cwd, 'exports/studio');
    const session = '20261217T090000Z';
    const run = (...args: string[]) =>
        execFileSync(process.execPath, ['src/scripts/studio-comparisons.ts', ...args], {
            cwd, encoding: 'utf8', stdio: 'pipe',
        });
    try {
        mkdirSync(join(cwd, 'src/scripts'), { recursive: true });
        for (const script of ['comparisons', 'reviews', 'screen', 'featured', 'screening-order', 'screening-wave']) {
            const file = 'src/scripts/studio-' + script + '.ts';
            copyFileSync(file, join(cwd, file));
        }
        mkdirSync(join(root, 'archive'), { recursive: true });
        for (const id of ['seer-grip', 'seer-split']) {
            const sha256 = createHash('sha256').update(id).digest('hex');
            const ticket = 'blind-' + createHash('sha256').update(id + ':' + sha256).digest('hex').slice(0, 20);
            const cache = join(root, 'screenings', ticket);
            const dir = join(root, 'cycles', id);
            mkdirSync(cache, { recursive: true });
            mkdirSync(dir, { recursive: true });
            const asset = 'archive/' + id;
            writeFileSync(join(root, asset + '.mp4'), id);
            writeFileSync(join(dir, 'report.json'), JSON.stringify({ asset, sha256, seconds: 61, source: 'fixture' }));
            // Fake cache entries isolate the protocol. Actual FFmpeg playback is checked separately.
            for (const start of [10, 20, 30, 40, 50]) {
                for (const ext of ['-pcm-v2.wav', '.jpg']) {
                    writeFileSync(join(cache, sha256.slice(0, 12) + '-' + start + '-10' + ext), id);
                }
            }
        }
        const pair = JSON.parse(run('--next', session));
        expect(pair.overviewEnd).toBe(20);
        expect(JSON.parse(run('--next', session, pair.token))).toEqual(pair);
        for (const side of ['A', 'B']) {
            const samples = pair.playback.segments[side];
            expect(samples).toHaveLength(5);
            expect(samples.at(-1).end).toBe(60);
            const media = readFileSync(pair.playback[side]);
            for (const sample of samples) {
                expect(readFileSync(sample.wav)).toEqual(media);
                expect(readFileSync(sample.frames)).toEqual(media);
            }
        }
        const draft = join(cwd, pair.draft);
        const note = {
            ...pair.template, model: 'fixture', choice: 'neither', priorExposure: true,
            timeA: 19, timeB: 55, observationA: 'fixture', observationB: 'fixture',
            recommendation: 'fixture', limitations: 'synthetic test',
        };
        writeFileSync(draft, JSON.stringify(note));
        expect(() => run('--submit', session, pair.token)).toThrow(/Missing comparison fields/);
        note.listening.audioA = 'first fixture';
        note.listening.audioB = 'second fixture';
        writeFileSync(draft, JSON.stringify(note));
        expect(run('--submit', session, pair.token)).toMatch(/Saved audiovisual/);
        expect(comparisons(root)[0].votes[0].listening).toEqual(note.listening);
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
}, 30000);

it('rotates games before variants and keeps the current manifest order independent of requests', () => {
    const pair = (source: string, finished: number) => ({
        source, finished, ids: [source + finished], requiresAudio: true, votes: [],
    });
    const older = pair('wolves', 10);
    const newer = pair('wolves', 40);
    const other = pair('words', 20);
    const rows = [older, newer, other];
    expect(prioritizePairs(rows, 'one')).toEqual([newer, other, older]);
    expect(prioritizePairs(rows, 'two')).toEqual([newer, other, older]);
    expect(rows).toEqual([older, newer, other]);
    const viewed = { ...newer, votes: [{ session: 'one', priorExposure: false }] };
    expect(prioritizePairs([viewed, older, other], 'two')).toEqual([other, older, viewed]);
});

it('reserves an older fresh trial across modalities while preserving clean reverse checks', () => {
    const done = {
        ids: ['completed'], source: 'done',
        votes: ['one', 'two'].map(session => ({session, priorExposure: false})),
    };
    const old = { ids: ['legacy'], source: 'a', finished: 1, votes: [] };
    const current = { ids: ['new'], source: 'b', finished: 100, requiresAudio: true, votes: [] };
    expect(prioritizePairs([done, done, current, old], 'three')[0]).toBe(old);
    const incomplete = { ...current, votes: done.votes.slice(0, 1) };
    expect(prioritizePairs([done, done, incomplete, old], 'three')[0]).toBe(incomplete);
});

it('keeps the two ending lengths attached to their films when order reverses', () => {
    const pair = {
        ids: ['long', 'short'] as [string, string],
        start: 39.75, duration: 21.25, secondDuration: 17.25, requiresAudio: true, question: 'Ending?',
    };
    const vote = {
        model: 'fixture', choice: 'B' as const, priorExposure: false, timeA: 60, timeB: 56,
        observationA: 'first', observationB: 'second', recommendation: 'retry', limitations: 'synthetic',
        listening: { start: 39.75, end: 61, endB: 57, audioA: 'one', audioB: 'two' },
    };
    expect(validVote(vote, pair)).toBe(true);
    expect(validVote({ ...vote, timeB: 57 }, pair)).toBe(false);
    expect(validVote({ ...vote, listening: { ...vote.listening, endB: undefined } }, pair)).toBe(false);
    expect(validVote(vote, pair, true)).toBe(false);
    const reverse = { ...vote, timeA: 56, timeB: 60, listening: { ...vote.listening, end: 57, endB: 61 } };
    expect(validVote(reverse, pair, true)).toBe(true);
    expect(validVote({ ...reverse, timeA: 60 }, pair, true)).toBe(false);
});
