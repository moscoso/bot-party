import { expect, it } from 'vitest';
import { findEcho } from './studio-echo';

function example() {
    const events: Parameters<typeof findEcho>[0]['events'] = [];
    function add(type: string, data: (typeof events)[number]['data']) {
        events.push({ seq: events.length + 1, type, visibility: { scope: 'public' }, data });
    }
    function turn(team: string, word: string, text: string, outcome: string) {
        add('player.spoke', { playerId: team + '-clue', label: 'gives the clue', text: 'test ' + events.length });
        add('player.spoke', { playerId: team + '-guess', text, label: 'suggests ' + word });
        add('codenames.reveal', { team, word, outcome });
    }
    turn('red', 'BOAT', 'It floats.', 'neutral');
    turn('red', 'CLOUD', 'Floating over us.', 'correct');
    turn('blue', 'TOWER', 'Tall.', 'correct');
    add('codenames.result', { winner: 'blue' });
    return {
        id: 'fixture',
        gameType: 'codenames',
        seats: [{ id: 'fixture', provider: 'fixture', model: 'synthetic' }],
        events,
    };
}
it('finds other inflected words on either team using only visible guesses', () => {
    const game = example();
    expect(findEcho(game)?.echo).toBe('float');
    game.events[4].visibility.scope = 'private';
    expect(findEcho(game)).toBeUndefined();
});
it('abstains when the finish is incomplete or the guesser changed', () => {
    const game = example();
    game.events[4].data.playerId = 'different';
    expect(findEcho(game)).toBeUndefined();
    const partial = example();
    partial.events.pop();
    expect(findEcho(partial)).toBeUndefined();
});
