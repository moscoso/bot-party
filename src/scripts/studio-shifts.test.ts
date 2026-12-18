import { test } from 'vitest';
import assert from 'node:assert/strict';
import { findShifts } from './studio-shifts.ts';
import type { DuelGame } from './studio-duel-search.ts';

function scan(reply = 'Concrete center?', speaker = 'B', scope = 'public', claim = 'Concrete center') {
    const events = [
        ['A', 'Unverifiable center'],
        ['A', claim],
        [speaker, reply],
    ].map(([playerId, text], seq) => ({
        seq,
        type: 'player.spoke',
        visibility: { scope: seq === 1 ? scope : 'public' },
        data: { playerId, text },
    }));
    return findShifts({ events } as unknown as DuelGame);
}
test('only another speaker repeating the subject and emphasis earns a response bonus', () => {
    assert.equal(scan()[0].response, 2);
    assert.equal(scan(undefined, 'A')[0].response, null);
    assert.equal(scan('Concrete evidence')[0].response, null);
    assert.equal(scan('The center?')[0].response, null);
});
test('private claims and unrelated topics are excluded', () => {
    assert.deepEqual(scan(undefined, undefined, 'private'), []);
    assert.deepEqual(scan(undefined, undefined, 'public', 'Concrete evidence'), []);
});
