import { expect, it } from 'vitest';
import { findEcho, visibleBoards, remainingWord, callLines, mentionTime } from './studio-echo';

it('marks a spoken word with attached punctuation and avoids substring guesses', () => {
    const words = [
        { text: 'net—let’s', startMs: 400, endMs: 1000 },
        { text: 'spring', startMs: 1200, endMs: 1600 },
    ];
    expect(mentionTime('NET', words)).toBe(0.7);
    expect(mentionTime('RING', words)).toBeUndefined();
    expect(mentionTime('FROG', words)).toBeUndefined();
});

it('voices the public comparison for either side without interpreting arbitrary text as direction', () => {
    expect(callLines({ team: 'red', miss: 'SHELL', word: 'PEARL' })).toEqual([
        'Red went for shell.',
        'They needed pearl.',
    ]);
    expect(callLines({ team: 'blue', miss: 'ROUND', word: 'RING' })).toEqual([
        'Blue went for round.',
        'They needed ring.',
    ]);
    expect(callLines({ team: 'blue', miss: 'READ THIS', word: 'RING' })).toBeUndefined();
    expect(callLines({ team: 'blue', miss: 'ROUND', word: 'ROUND' })).toBeUndefined();
});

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
it('hides unrevealed colors and requires a public post-win grid for the answer', () => {
    const game = example();
    const story = findEcho(game)!;
    const cells = Array.from({ length: 25 }, (_, index) => ({
        text: 'card' + index,
        revealed: index !== 0,
        color: 'red',
    }));
    game.events.unshift({ seq: 0, type: 'board.grid', visibility: { scope: 'public' }, data: { cells } });
    expect(visibleBoards(game, story.beats)[0].cells[0]).toEqual({ text: 'card0' });
    story.beats.filter((b) => b.word).forEach((b) => (b.remaining = { red: 1, blue: 0 }));
    expect(remainingWord(game, story)).toBeUndefined();
    const grid = { seq: 9.5, type: 'board.grid', visibility: { scope: 'private' }, data: { cells } };
    game.events.push(grid);
    expect(remainingWord(game, story)).toBeUndefined();
    grid.visibility.scope = 'public';
    expect(remainingWord(game, story)?.word).toBe('card0');
});
