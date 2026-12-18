import { expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { duetTrials, registerDuet } from './studio-duet-review';

it('registers only matched edits and preserves trimmed speech in seconds', () => {
    const root = mkdtempSync(join(tmpdir(), 'duet-test-'));
    try {
        mkdirSync(join(root, 'archive'));
        mkdirSync(join(root, 'duet'));
        const asset = join(root, 'archive/duet-secret');
        const edit = join(root, 'duet/secret-edit');
        writeFileSync(
            edit + '.json',
            JSON.stringify({
                mode: 'secret',
                duration: 25,
                lines: [{ start: 4.25, end: 12.48, offset: 3500, words: [{ text: 'my' }, { text: 'vote.' }] }],
            }),
        );
        writeFileSync(edit + '.mp4', 'fixture');
        writeFileSync(asset + '.mp4', 'wrong');
        expect(() => registerDuet(root, 'secret')).toThrow();
        expect(duetTrials(root)).toEqual([]);
        writeFileSync(asset + '.mp4', 'fixture');
        registerDuet(root, 'secret');
        const film = JSON.parse(readFileSync(asset + '.json', 'utf8'));
        expect(film.timeline[0]).toMatchObject({ text: 'my vote.', t: 4.25, duration: 8.98 });
        expect(duetTrials(root).map((task) => task.id)).toEqual(['duet-secret']);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});
