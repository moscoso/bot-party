import { cardPaths } from './studio-card-paths.ts';
import { expect, it } from 'vitest';
import { conflicts } from './studio-conflicts';
function row(seq: number, type: string, data: Parameters<typeof conflicts>[0]['events'][number]['data']) {
    return { seq, type, data, visibility: { scope: 'public' } };
}
const game = {
    id: 'fixture',
    gameType: 'onuw',
    seats: [],
    events: [
        row(1, 'board.status', { entries: [{ key: 'deck', value: 'Seer, Robber, Insomniac, Villager ×2' }] }),
        row(2, 'player.spoke', { playerId: 'A', label: 'claims Insomniac', text: 'I am the Insomniac.' }),
        row(3, 'player.spoke', { playerId: 'B', label: 'claims Insomniac', text: 'I took the Insomniac.' }),
        row(4, 'player.revealed', { playerId: 'A', role: 'Robber', detail: 'dealt Insomniac' }),
        row(5, 'player.revealed', { playerId: 'B', role: 'Insomniac', detail: 'dealt Robber' }),
    ],
};
it('requires reciprocal public evidence before reporting a swap', () => {
    expect(conflicts(game)[0].kind).toBe('reciprocal-reveal');
    const copy = structuredClone(game);
    copy.events[4].visibility.scope = 'private';
    expect(conflicts(copy)[0].kind).toBe('shared-label');
});
it('recognizes a unique role twice in one account and ignores a duplicated role', () => {
    const check = (role: string) =>
        conflicts({
            ...game,
            events: [
                game.events[0],
                row(2, 'player.spoke', {
                    playerId: 'X',
                    text: "I'M the " + role + '. I checked center 1 and 2: ' + role + ' and Robber.',
                }),
            ],
        });
    expect(check('Seer')[0].kind).toBe('unique-role');
    expect(check('Villager')).toEqual([]);
});
it('checks policy counts as multisets', () => {
    const check = (claim: string) =>
        conflicts({
            ...game,
            gameType: 'secret-hitler',
            events: [row(1, 'secret-hitler.claim', { round: 1, playerId: 'A', office: 'president', claim })],
        });
    expect(check('FLF→LF')).toEqual([]);
    expect(check('FLF→LL')[0].kind).toBe('impossible-pass');
});
it('keeps all four cards when a second swap involves an already moved card', () => {
    const { original, first, claimed } = cardPaths();
    expect(first).toEqual([1, 0, 2, 3]);
    expect(claimed).toEqual([2, 0, 1, 3]);
    for (const state of [first, claimed]) expect([...state].sort()).toEqual(original);
});
