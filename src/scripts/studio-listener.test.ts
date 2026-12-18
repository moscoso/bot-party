import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { pending } from './studio-queue.ts';
import { listenerTrials } from './studio-listener.ts';

test('accepts a registered preview outside the slate only for the intended parent', () => {
    const root = mkdtempSync(join(tmpdir(), 'studio-parent-'));
    const folder = join(root, 'cycles', 'preview');
    mkdirSync(folder, { recursive: true });
    const trial = { id: 'followup', asset: 'archive/followup', impact: 2, hypothesis: 'test', after: 'preview' };
    const ready = () => pending(root, [trial]).some((row) => row.id === trial.id);
    expect(ready()).toBe(false);
    const report = (id: string) =>
        writeFileSync(join(folder, 'report.json'), JSON.stringify({ id, sha256: 'a'.repeat(64) }));
    report('unrelated');
    expect(ready()).toBe(false);
    report('preview');
    expect(ready()).toBe(true);
    expect(pending(root, [{ ...trial, trigger: 'missing' }]).some((row) => row.id === trial.id)).toBe(false);
    expect(() => pending(root, [{ ...trial, after: '../preview' }])).toThrow('Invalid parent');
});

test('a stale producer recommendation cannot initiate a listener render', () => {
    const root = mkdtempSync(join(tmpdir(), 'studio-stale-'));
    const folder = join(root, 'cycles', 'high-rewind');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'report.json'), JSON.stringify({ sha256: 'a'.repeat(64) }));
    writeFileSync(join(folder, 'producer.json'), JSON.stringify({
        role: 'producer', hash: 'b'.repeat(64), recommendations: ['cards over a live reaction shot'],
    }));
    expect(listenerTrials(root)).toEqual([]);
});
