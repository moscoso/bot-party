import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { coversMovie, listeningProgress, nextScreeningWindow, screeningTicket } from './studio-reviews';

it('resumes a 254.93 second film in fresh processes without reporting a partial verdict',()=>{
    const cwd = mkdtempSync(join(tmpdir(),'studio-long-review-'));
    const root = join(cwd,'exports/studio');
    const id = 'fixture-long';
    const report = {
        seconds:254.93,asset:'archive/'+id,
        sha256:createHash('sha256').update('synthetic media fixture').digest('hex'),
    };
    const ticket = screeningTicket(id,report.sha256);
    const status = ()=>listeningProgress(root,id,report);
    const run = (...args:string[])=>JSON.parse(execFileSync(process.execPath,
        [resolve('src/scripts/studio-screen.ts'),...args],{cwd,encoding:'utf8',stdio:'pipe'}));
    try {
        mkdirSync(join(root,'cycles',id),{recursive:true});
        mkdirSync(join(root,'archive'));
        writeFileSync(join(root,'cycles',id,'report.json'),JSON.stringify(report));
        writeFileSync(join(root,report.asset+'.mp4'),'synthetic media fixture');
        expect(status()).toContain('not started');
        const initial = run(ticket,'--listen');
        expect(status()).toContain('no opening');
        expect(initial.nextWithAudio).toEqual({start:0,end:30});
        const notes = JSON.parse(readFileSync(initial.draft,'utf8'));
        const save = ()=>writeFileSync(initial.draft,JSON.stringify(notes));
        notes.windows = ['0-30','60-90'];
        save();
        expect(status()).toContain('first 30.0s');
        expect(run(ticket,'--listen').nextWithAudio).toEqual({start:30,end:60});
        expect(()=>run(ticket,'--submit')).toThrow(/entire film/);
        notes.windows.push('30-60');
        save();
        for (let start=90;start<report.seconds;start+=30) {
            const end = Math.min(start+30,report.seconds);
            const resumed = run(ticket,'--listen');
            expect(resumed.nextWithAudio).toEqual({start,end});
            notes.windows.push(start+'-'+end);
            save();
        }
        expect(status()).toContain('critique incomplete');
        expect(run(ticket,'--listen')).toMatchObject({nextWithAudio:null,readyToSubmit:false});
        expect(()=>run(ticket,'--submit')).toThrow(/Incomplete independent/);
        notes.hash='stale';
        save();
        expect(status()).toContain('mismatch');
        expect(nextScreeningWindow(['0-5','9-10'],254.93,30)).toEqual({start:5,end:9});
        expect(()=>nextScreeningWindow([],254.93,31)).toThrow();
    } finally {
        rmSync(cwd,{recursive:true,force:true});
    }
},30000);

it('requires full coverage even with overlapping transitions and rounded encoder tails', () => {
    expect(coversMovie(['8–16', '0-8', '15.8-20.1', '5-6 transition'], 20.13)).toBe(true);
    expect(coversMovie(['0-8', '9-15'], 15)).toBe(false);
    expect(coversMovie(['0-8', '0-8'], 16)).toBe(false);
    expect(coversMovie(['4-12'], 12)).toBe(false);
    expect(coversMovie(['0-999'], 12)).toBe(false);
    expect(coversMovie(['0-8', '8-12'], 13)).toBe(false);
});

it('hides editions, separates identical files, skips unfinished reviews and verifies media on reveal', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'bot-party-ticket-'));
    const root = join(cwd, 'exports/studio');
    const run = (...args: string[]) =>
        JSON.parse(
            execFileSync(process.execPath, [resolve('src/scripts/studio-screen.ts'), ...args], {
                cwd,
                encoding: 'utf8',
                stdio: 'pipe',
            }),
        );
    try {
        const sha256 = createHash('sha256').update('fixture').digest('hex');
        for (const id of ['one', 'two', 'seen', 'partial', 'other']) {
            const folder = join(root, 'cycles', id);
            const asset = (id === 'other' ? 'quiz/' : 'match/') + id;
            mkdirSync(folder, { recursive: true });
            mkdirSync(join(root, asset, '..'), { recursive: true });
            writeFileSync(join(root, asset + '.mp4'), 'fixture');
            writeFileSync(
                join(folder, 'report.json'),
                id === 'partial' ? '{' : JSON.stringify({
                    asset, sha256, seconds: 5, source: id,
                    finished: id === 'other' ? '2026-12-18T01:00:00Z' : '2026-12-17T01:00:00Z',
                }),
            );
            if (id === 'seen')
                writeFileSync(
                    join(folder, 'independent.json'),
                    JSON.stringify({
                        productionPath: 'exports/studio/match/seen.mp4',
                        hash: sha256,
                        windows: ['0–5'],
                        scores: { sound: 3 },
                        reviewer: 'fixture',
                        model: 'fixture',
                        role: 'independent',
                        priorExposure: false,
                        heardAudio: true,
                        sawFrames: true,
                        strengths: ['fixture'],
                        weaknesses: ['fixture'],
                        recommendations: ['fixture'],
                        verdict: 'tested',
                        limitations: 'fixture',
                    }),
                );
        }
        const tickets = run('--pending');
        expect(tickets).toHaveLength(3);
        expect(Object.keys(tickets[0]).sort()).toEqual(['seconds', 'ticket']);
        const ids = tickets.map(({ ticket }: { ticket: string }) => run(ticket, '--reveal').id);
        expect(ids[0]).toBe('other');
        expect(ids.slice(1).sort()).toEqual(['one', 'two']);
        const visual = {
            productionPath: 'exports/studio/quiz/other.mp4',
            windows: ['0–5'],
            scores: { performances: null },
            verdict: 'tested',
            limitations: 'fixture',
        };
        writeFileSync(join(root, 'cycles/other/visual-only.json'), JSON.stringify({ ...visual, hash: 'wrong' }));
        expect(run('--pending', '--visual')).toHaveLength(3);
        writeFileSync(join(root, 'cycles/other/independent.json'), JSON.stringify(visual));
        expect(run('--pending', '--visual')).toHaveLength(2);
        expect(run('--pending')).toHaveLength(3);
        const producer = { ...visual, role: 'producer', hash: sha256, scores: { sound: 4 } };
        writeFileSync(join(root, 'cycles/other/producer.json'), JSON.stringify(producer));
        writeFileSync(join(root, 'cycles/other/audiovisual.json'), JSON.stringify(producer));
        expect(run('--pending')).toHaveLength(3);
        writeFileSync(
            join(root, 'cycles/other/audiovisual.json'),
            JSON.stringify({ ...visual, hash: sha256, scores: { sound: 4 } }),
        );
        expect(run('--pending')).toHaveLength(3);
        writeFileSync(
            join(root, 'cycles/other/audiovisual.json'),
            JSON.stringify({
                ...visual,
                hash: sha256,
                scores: { sound: 4 },
                role: 'independent',
                reviewer: 'fixture',
                model: 'fixture',
                priorExposure: true,
                heardAudio: true,
                sawFrames: true,
                strengths: ['fixture'],
                weaknesses: ['fixture'],
                recommendations: ['fixture'],
            }),
        );
        expect(run('--pending')).toHaveLength(2);
        writeFileSync(join(root, 'quiz/other.mp4'), 'changed');
        expect(() => run(tickets[0].ticket, '--reveal')).toThrow(/changed/);
        const ticket = tickets[1].ticket;
        const { draft, next } = run(ticket, '--listen');
        expect(next).toEqual({ start: 0, end: 5 });
        expect(draft).toContain(ticket);
        const notes = {
            ...JSON.parse(readFileSync(draft, 'utf8')),
            reviewer: 'fixture',
            model: 'fixture',
            priorExposure: false,
            heardAudio: true,
            sawFrames: true,
            windows: ['0-2', '3-5'],
            scores: { sound: 3 },
            strengths: ['0s fixture'],
            weaknesses: ['3s fixture'],
            recommendations: ['fixture'],
            verdict: 'fixture',
            limitations: 'Synthetic unit test only',
        };
        writeFileSync(draft, JSON.stringify(notes));
        expect(run('--pending')[0].ticket).toBe(ticket);
        expect(run(ticket, '--listen')).toMatchObject({ draft, next: { start: 2, end: 3 }, readyToSubmit: false });
        expect(JSON.parse(readFileSync(draft, 'utf8'))).toEqual(notes);
        expect(() => run(ticket, '--submit')).toThrow(/entire film/);
        notes.windows = ['0-3', '3-5'];
        for (const invalid of [
            { role: 'producer' },
            { hash: 'wrong' },
            { heardAudio: false },
            { scores: { sound: 6 } },
        ]) {
            writeFileSync(draft, JSON.stringify({ ...notes, ...invalid }));
            expect(() => run(ticket, '--submit')).toThrow();
        }
        writeFileSync(draft, JSON.stringify(notes));
        expect(run(ticket, '--listen')).toMatchObject({ next: null, readyToSubmit: true });
        expect(run(ticket, '--submit').accepted).toBe(true);
        expect(run('--pending')).toHaveLength(1);
        expect(() => run(ticket, '--submit')).toThrow(/Already reviewed/);
        writeFileSync(join(root, 'STOP'), '');
        expect(() => run('--pending')).toThrow(/paused/);
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
}, 20000);
