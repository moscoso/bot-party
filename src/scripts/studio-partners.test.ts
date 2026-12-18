import { expect, it } from 'vitest';
import { changesOfPartner } from './studio-partners';

function sample() {
    const move = (seq: number, type: string, data: Parameters<typeof changesOfPartner>[0][number]['data']) => ({
        seq,
        type,
        data,
        visibility: { scope: 'public' },
    });
    return [
        move(2, 'vote.cast', { voterId: 'C', choice: 'Nein', ballot: 'election-2' }),
        move(4, 'secret-hitler.government', { round: 2, elected: false, president: 'A', chancellor: 'B', nein: ['C'] }),
        move(6, 'player.spoke', { playerId: 'C', to: 'B' }),
        move(8, 'player.reacted', { playerId: 'B', to: 'C' }),
        move(9, 'secret-hitler.government', {
            round: 3,
            elected: true,
            president: 'C',
            chancellor: 'B',
            ja: ['C'],
            nein: [],
        }),
        move(12, 'secret-hitler.policy', { president: 'C', chancellor: 'B', chaos: false }),
    ];
}
it('links a no voter to their next successful nomination without hardcoded seats', () => {
    expect(changesOfPartner(sample().reverse())).toMatchObject([
        { reason: 2, offer: 6, reply: 8, accepted: 9, policy: 12, report: null },
    ]);
});
it('ignores private evidence and unrelated votes or policies', () => {
    for (const index of [0, 1, 2, 4, 5]) {
        const events = sample();
        events[index].visibility.scope = 'private';
        expect(changesOfPartner(events)).toEqual([]);
    }
    const events = sample();
    events[3].visibility.scope = 'private';
    expect(changesOfPartner(events)[0].reply).toBeNull();
    events[0].data.ballot = 'election-1';
    expect(changesOfPartner(events)).toEqual([]);
    const chaos = sample();
    chaos[5].data.chaos = true;
    expect(changesOfPartner(chaos)).toEqual([]);
});
