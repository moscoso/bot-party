import { expect, it } from 'vitest';
import { missedTickets } from './studio-ticket-irony';

function fixture(): Parameters<typeof missedTickets>[0] {
    const visibility = { scope: 'public' };
    const roles = ['Liberal', 'Liberal', 'Liberal', 'Fascist', 'Hitler'];
    return {
        id: 'fixture',
        gameType: 'secret-hitler',
        seats: [],
        events: [
            {
                seq: 1,
                type: 'secret-hitler.government',
                visibility,
                data: { president: '1', chancellor: '2', elected: false, nein: ['0'] },
            },
            {
                seq: 2,
                type: 'secret-hitler.government',
                visibility,
                data: { president: '3', chancellor: '4', elected: true, ja: ['0'] },
            },
            ...roles.map((role, i) => ({
                seq: i + 3,
                type: 'player.revealed',
                visibility,
                data: { playerId: String(i), role },
            })),
            { seq: 8, type: 'game.ended', visibility, data: {} },
        ],
    };
}

it('connects a single liberal voter across a rejection and a later election', () => {
    expect(missedTickets(fixture())).toEqual([{ voter: '0', rejected: 1, accepted: 2, result: 8 }]);
});

it('abstains when the reveal or the earlier vote is missing from public play', () => {
    for (const index of [0, 1, 2, 3, 4, 5, 6, 7]) {
        const game = fixture();
        game.events[index].visibility = { scope: 'spectators' };
        expect(missedTickets(game)).toEqual([]);
    }
});

it('does not imply the voter could see hidden roles or mix different voters', () => {
    const game = fixture();
    game.events[1].data.ja = ['1'];
    expect(missedTickets(game)).toEqual([]);
    game.events[1].data.ja = ['0'];
    game.events[2].data.role = 'Fascist';
    expect(missedTickets(game)).toEqual([]);
});
