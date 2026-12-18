import { expect, it } from 'vitest';
import { findEcho, visibleBoards, remainingWord, callLines, mentionTime, reactionAt, sportsmanship } from './studio-echo';
import { sustainedPoses } from './studio-reaction-motion';

it('flags a held body even when a small part of the picture moves',()=>{
    const size=165*79;
    const frames=Buffer.alloc(size*15);
    for(let i=1;i<15;i+=2)frames.fill(255,i*size,i*size+200);
    expect(sustainedPoses(frames,11).windows).toEqual([{start:11,end:11+14/6}]);
    frames.fill(255,7*size,8*size);
    expect(sustainedPoses(frames,11).windows).toEqual([]);
});

it('separates the offer, acceptance and release',()=>{
    expect(sportsmanship(-2.2,true).reach).toBe(1);
    expect(sportsmanship(-2.2,false).reach).toBe(0);
    for(const winner of [true,false]){
        expect(sportsmanship(-1.4,winner).reach).toBe(1);
        expect(sportsmanship(0,winner).reach).toBe(0);
    }
});

it('keeps the other guesser quiet and defers shock until the result', () => {
    const story = findEcho(example())!;
    const film = {
        ...story,
        timeline: story.beats.map((beat, index) => ({ ...beat, id: String(index), start: index * 3, duration: 2 })),
        fps: 24,
        clock: 18,
        linear: true,
        references: [],
    };
    const before = reactionAt(film, 'red', 4.55, 0.8);
    expect(before.pride).toBeGreaterThan(0);
    expect(before.shock).toBe(0);
    expect(before.voice).toBe(0.8);
    expect(reactionAt(film, 'blue', 4.55, 0.8).voice).toBe(0);
    expect(reactionAt(film, 'red', 5.2, 0).shock).toBeGreaterThan(0.8);
    expect(reactionAt(film, 'red', 5.8, 0).slump).toBeGreaterThan(0.8);
    expect(reactionAt(film, 'blue', 5.8, 0).pride).toBeGreaterThan(0.8);
});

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
