import { expect, it } from 'vitest';
import { discardCallback, investigation, pauseBoundary } from './studio-refrain';

it('holds through short gaps and refuses to borrow from the next line', () => {
    const samples = new Int16Array(16000).fill(800);
    samples.fill(0, 8000, 8640);
    samples.fill(0, 11200, 12800);
    expect(pauseBoundary(samples, 1, 1.7)).toBeCloseTo(1.54);
    expect(pauseBoundary(samples, 1, 1.51)).toBe(1);
    expect(pauseBoundary(samples, 1, 1.02)).toBe(1);
});

it('requires the same publicly investigated seat, claim and later role reveal', () => {
    const game: Parameters<typeof investigation>[0] = example();
    game.events = [
        { seq: 1, type: 'narration', visibility: { scope: 'public' }, data: { text: "B investigates C's loyalty." } },
        {
            seq: 2,
            type: 'player.spoke',
            visibility: { scope: 'public' },
            data: { playerId: 'B', to: 'C', text: 'I saw Liberal on C.' },
        },
        { seq: 4, type: 'player.revealed', visibility: { scope: 'public' }, data: { playerId: 'C', role: 'Fascist' } },
    ];
    expect(investigation(game, 'B', 3)).toEqual({ subject: 'C', check: 1, claim: 2, reveal: 4 });
    for (const row of game.events) {
        row.visibility.scope = 'private';
        expect(investigation(game, 'B', 3)).toBeUndefined();
        row.visibility.scope = 'public';
    }
    game.events[2].data.playerId = 'A';
    expect(investigation(game, 'B', 3)).toBeUndefined();
});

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
