import { expect, it } from 'vitest';
import { discardCallback } from './studio-refrain';

function example() {
    const rows = [
        ['player.spoke', { playerId: 'A', text: 'No choice' }],
        ['player.spoke', { playerId: 'B', text: 'No choice' }],
        ['player.spoke', { playerId: 'C', text: 'No choice' }],
        ['secret-hitler.claim', { playerId: 'B', office: 'president', claim: 'FFL→FF', round: 3 }],
        ['player.spoke', { playerId: 'B', text: 'I discarded the Liberal' }],
        ['player.spoke', { playerId: 'C', text: 'B, you threw it away?' }],
        ['player.spoke', { playerId: 'A', text: 'B, your discarded Liberal worries me.' }],
        ['secret-hitler.execution', { target: 'B', president: 'A', wasHitler: true }],
        ['game.ended', { winningTeams: ['liberal'] }],
    ] as const;
    return {
        id: 'fixture',
        seats: [],
        gameType: 'secret-hitler',
        events: rows.map(([type, data], seq) => ({
            seq,
            type,
            data: JSON.parse(JSON.stringify(data)),
            visibility: { scope: 'public' },
        })),
    };
}

it('links the final choice to the same player’s public admission and requires distinct voices', () => {
    expect(discardCallback(example())).toMatchObject({
        target: 'B',
        president: 'A',
        admission: 4,
        protest: 5,
        chorus: [0, 1, 2],
    });
    const repeated = example();
    repeated.events[0].data.playerId = 'B';
    expect(discardCallback(repeated)).toBeUndefined();
    const mismatch = example();
    mismatch.events[7].data.target = 'C';
    expect(discardCallback(mismatch)).toBeUndefined();
    for (const row of example().events) {
        const incomplete = example();
        incomplete.events[row.seq].visibility.scope = 'private';
        expect(discardCallback(incomplete)).toBeUndefined();
    }
});
