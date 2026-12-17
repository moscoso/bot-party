import { expect, it } from 'vitest';
import { assessPauses } from './studio-articulation';
import { pending } from './studio-queue';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

it('requires both speech and silence and does not equate a frozen mouth with good acting', () => {
    const frames = Array.from({ length: 60 }, (_, i) => ({ t: i / 24, height: 16, level: i < 30 ? 0 : 0.12 }));
    expect(assessPauses(frames.slice(0, 30)).needsTrial).toBe(false);
    expect(assessPauses(frames).needsTrial).toBe(true);
    const silent = frames.map((frame) => ({ ...frame, height: 3 }));
    expect(assessPauses(silent).loudOpen).toBe(0);
    expect(assessPauses(frames.map((frame) => (frame.level ? frame : { ...frame, height: 3 })))).toMatchObject({
        quietOpen: 0,
        loudOpen: 1,
        needsTrial: false,
    });
});

it('queues a measured follow-up only for the matching media and stops after completion', () => {
    const root = mkdtempSync(join(tmpdir(), 'studio-pause-'));
    const save = (id: string, name: string, data: unknown) => {
        const folder = join(root, 'cycles', id);
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, name + '.json'), JSON.stringify(data));
    };
    try {
        const id = 'orbit-reveal';
        const next = () => pending(root).some((task) => task.id === id + '-sync');
        const sha256 = 'a'.repeat(64);
        save(id, 'report', { asset: 'match/orbit-reveal', sha256, flags: [] });
        const probe = { critic: 'portrait-pauses-v1', needsTrial: true, hash: 'stale' };
        save(id, 'articulation', probe);
        expect(next()).toBe(false);
        save(id, 'articulation', { ...probe, hash: sha256 });
        expect(next()).toBe(true);
        save(id + '-sync', 'report', { flags: [] });
        expect(next()).toBe(false);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});
