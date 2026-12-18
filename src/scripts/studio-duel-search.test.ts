import { test, expect } from 'vitest';
import { findDuels, type DuelGame } from './studio-duel-search.ts';
import { crossEdit } from './studio-cross.ts';

function sample(): DuelGame {
    const events = [
        ['player.spoke', { playerId: 'A', text: 'B, explain?' }],
        ['player.spoke', { playerId: 'B', text: 'A, you first!' }],
        ['player.spoke', { playerId: 'A', text: 'I asked B.' }],
        ['vote.cast', { voterId: 'A', choice: 'B' }],
        ['vote.cast', { voterId: 'B', choice: 'A' }],
        ['vote.tallied', { counts: { A: 1, B: 1 }, outcome: 'Nobody dies' }],
        ['player.revealed', { playerId: 'A', role: 'Seer' }],
        ['player.revealed', { playerId: 'B', role: 'Villager' }],
        ['game.ended', { reason: 'No wolves', winningTeams: ['village'] }],
    ] as const;
    return {
        gameType: 'onuw',
        id: 'example',
        seats: ['A', 'B'].map((id) => ({ id, model: 'example' })),
        events: events.map(([type, data], i) => ({
            seq: i + 1,
            type,
            visibility: { scope: 'public' },
            data: JSON.parse(JSON.stringify(data)),
        })),
    };
}

test('require reciprocal public votes, a public challenge and a later answer', () => {
    const game = sample();
    expect(findDuels(game)[0]).toMatchObject({ seq: [1, 2, 3], direct: true, question: true, ballot: [4, 5] });
    game.events[4].visibility.scope = 'private';
    expect(findDuels(game)).toEqual([]);
    const privateSpeech = sample();
    privateSpeech.events[1].visibility.scope = 'private';
    expect(findDuels(privateSpeech)).toEqual([]);
    const substring = sample();
    substring.events[0].data.text = 'B-2, explain?';
    expect(findDuels(substring).some((d) => d.seq.includes(1))).toBe(false);
});
test('fail closed on changed vote counts or hidden final roles', () => {
    const game = sample();
    const recording = () => {
        throw new Error('should fail before requesting a recording');
    };
    game.events[5].data.counts!.A = 3;
    expect(() => crossEdit(game, recording, false)).toThrow(/1|3/);
    game.events[5].data.counts!.A = 1;
    game.events[6].visibility.scope = 'private';
    expect(() => crossEdit(game, recording, false)).toThrow();
});
