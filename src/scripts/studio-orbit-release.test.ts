import { expect, test } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tableTrials } from './studio-orbit-release.ts';

test('do not assemble an interrupted desk render even if the last frame exists', () => {
    const root = mkdtempSync(join(tmpdir(), 'spyfall-'));
    try {
        const folder = join(root, 'orbit-full');
        mkdirSync(folder);
        const source = join(root, 'cycles', 'orbit-name');
        mkdirSync(source, { recursive: true });
        writeFileSync(join(source, 'report.json'), '{}');
        const frame = (n: number) => writeFileSync(join(folder, String(n).padStart(4, '0') + '.jpg'), 'test');
        for (let i = 0; i < 632; i++) if (i !== 220) frame(i);
        expect(tableTrials(root)).toEqual([]);
        frame(220);
        expect(tableTrials(root)).toMatchObject([{ id: 'orbit-full', after: 'orbit-name' }]);
        const baseline = join(root, 'cycles', 'orbit-full');
        mkdirSync(baseline);
        writeFileSync(join(baseline, 'report.json'), JSON.stringify({ sha256: 'current' }));
        const recommend = (hash: string) =>
            writeFileSync(
                join(baseline, 'producer.json'),
                JSON.stringify({
                    role: 'producer',
                    hash,
                    recommendations: ['Reveal the spy up front'],
                }),
            );
        recommend('stale');
        expect(tableTrials(root)).toHaveLength(1);
        recommend('current');
        expect(tableTrials(root)).toContainEqual(expect.objectContaining({ id: 'orbit-inside', after: 'orbit-full' }));
    } finally {
        rmSync(root, { recursive: true });
    }
});
