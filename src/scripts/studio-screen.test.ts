import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { coversMovie } from './studio-reviews';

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
                id === 'partial' ? '{' : JSON.stringify({ asset, sha256, seconds: 5 }),
            );
            if (id === 'seen')
                writeFileSync(
                    join(folder, 'independent.json'),
                    JSON.stringify({
                        productionPath: 'exports/studio/match/seen.mp4',
                        hash: sha256,
                        windows: ['0–5'],
                        scores: { sound: 3 },
                        verdict: 'tested',
                        limitations: 'fixture',
                    }),
                );
        }
        const tickets = run('--pending');
        expect(tickets).toHaveLength(3);
        expect(Object.keys(tickets[0]).sort()).toEqual(['seconds', 'ticket']);
        const ids = tickets.map(({ ticket }: { ticket: string }) => run(ticket, '--reveal').id);
        expect(ids.slice(0, 2).sort()).toEqual(['one', 'two']);
        expect(ids[2]).toBe('other');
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
        expect(run('--pending')).toHaveLength(2);
        writeFileSync(join(root, 'quiz/other.mp4'), 'changed');
        expect(() => run(tickets[2].ticket, '--reveal')).toThrow(/changed/);
        writeFileSync(join(root, 'STOP'), '');
        expect(() => run('--pending')).toThrow(/paused/);
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
}, 20000);
