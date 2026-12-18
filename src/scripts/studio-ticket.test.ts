import { it, expect } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { captionTail, ticketTrials, voterChanges } from './studio-ticket.ts';
import { eligibleTrials } from './studio-queue.ts';

it('pairs simultaneous votes by seat, rejecting duplicate and missing ballots', () => {
    const first = { ja: ['A'], nein: ['B', 'C'] };
    expect(voterChanges(first, { ja: ['C', 'A'], nein: ['B'] })).toEqual([
        { name: 'A', previous: true, current: true },
        { name: 'B', previous: false, current: false },
        { name: 'C', previous: false, current: true },
    ]);
    expect(() => voterChanges(first, { ja: ['A', 'A'], nein: ['C'] })).toThrow();
    expect(() => voterChanges(first, { ja: ['A'], nein: ['C'] })).toThrow();
});

it('requires matching review and measurement hashes, predecessor flag and quiet time inside the ballot', () => {
    const root = mkdtempSync(join(tmpdir(), 'ballot-'));
    try {
        function save(id: string, file: string, data: unknown) {
            const folder = join(root, 'cycles', id);
            mkdirSync(folder, { recursive: true });
            writeFileSync(join(folder, file + '.json'), JSON.stringify(data));
        }
        const baseline = { asset: 'archive/chefs-partner', sha256: 'a'.repeat(64) };
        const review = { role: 'producer', weaknesses: ['Same chancellor sounds like sane chancellor.'] };
        save('chefs-partner', 'report', baseline);
        save('chefs-partner', 'producer', { ...review, hash: 'stale' });
        expect(ticketTrials(root)).toEqual([]);
        save('chefs-partner', 'producer', { ...review, hash: baseline.sha256 });
        const queue = () => eligibleTrials(ticketTrials(root), new Map(), new Set(), []);
        expect(queue().map((x) => x.id)).toEqual(['ticket-unanimous']);
        const done = new Map([['ticket-unanimous', { flags: ['unseen-switches'] }]]);
        expect(eligibleTrials(ticketTrials(root), done, new Set(), []).map((x) => x.id)).toEqual(['ticket-switch']);
        const report = { asset: 'archive/ticket-switch', sha256: 'b'.repeat(64) };
        save('ticket-switch', 'report', report);
        function measure(hash: string, start: number) {
            save('ticket-switch', 'holds', {
                asset: report.asset,
                hash,
                probe: 'quiet-hold-v1',
                windows: [{ start, end: start + 2 }],
            });
            return ticketTrials(root).some((t) => t.id === 'ticket-turn');
        }
        expect(measure('stale', 24)).toBe(false);
        expect(measure(report.sha256, 6)).toBe(false);
        expect(measure(report.sha256, 24.5)).toBe(true);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

it('keeps the insert onscreen through the last frame of a removed caption', () => {
    expect(captionTail(28.47077, 679)).toBe(5);
    expect(captionTail(28.5, 684)).toBe(0);
    expect(captionTail(28.5, 686)).toBe(0);
});
