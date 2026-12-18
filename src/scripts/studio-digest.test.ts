import { expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest, inWindow } from './studio-digest';

it('reports rolling activity, failures and viewer feedback separately', () => {
    const root = mkdtempSync(join(tmpdir(), 'studio-digest-'));
    const now = Date.parse('2026-12-17T03:00:00Z');
    const at = '2026-12-16T23:45:00Z';
    try {
        expect(inWindow('2026-12-16T03:00:00Z', now)).toBe(false);
        expect(inWindow('2026-12-17T04:00:00Z', now)).toBe(false);
        const folder = join(root, 'cycles', 'example');
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, 'failed.json'), JSON.stringify({ started: at, costUSD: 1 }));
        writeFileSync(
            join(folder, 'report.json'),
            JSON.stringify({ finished: at, asset: 'match/film', seconds: 60, costUSD: 2, hypothesis: 'Opening' }),
        );
        writeFileSync(
            join(root, 'feedback.jsonl'),
            JSON.stringify({ at, kind: 'Preference', choice: 'B', pair: 'scene', note: '[link](url)' }),
        );
        const report = digest(root, now, 'fixture');
        expect(report).toContain('later rendered');
        expect(report).toContain('0 pending pairs require listening.');
        expect(report).not.toContain('No paired listening verdict');
        expect(report).toContain('$3.00');
        expect(report).toContain('film missing');
        expect(report).toContain('Preference');
        expect(report).not.toContain('[link](url)');
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});
