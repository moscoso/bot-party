import { test, expect } from 'vitest';
import { screeningOrder } from './studio-screening-order.ts';
import { featuredMatches } from './studio-featured.ts';

const films = ['a', 'b', 'a', 'b', 'a', 'b', 'c', 'd'].map((source, finished) => ({
    ticket: String(finished),
    seconds: 10,
    source,
    finished,
    interrupted: finished === 0,
}));
test('resume first, diversify recent screenings and keep the entire backlog', () => {
    const sorted = screeningOrder(films, (n) => n - 1);
    expect(sorted.slice(0, 4).map((f) => f.ticket)).toEqual(['0', '7', '6', '5']);
    expect(sorted[4].finished).toBeLessThan(4);
    expect(sorted[5].source).toBe('a');
    expect(sorted.map((f) => f.ticket).sort()).toEqual(films.map((f) => f.ticket));
});
test('an older cut can lead without losing newer tickets', () => {
    const sorted = screeningOrder(films.slice(1), () => 0);
    expect(sorted[0].finished).toBeLessThan(4);
    expect(sorted[1].ticket).toBe('7');
    expect(screeningOrder([])).toEqual([]);
});

test('resume before full episodes, then preserve every internal experiment', () => {
    const queue = screeningOrder(films.map(film => ({
        ...film, featured: film.finished < 3,
    })), () => 0);
    expect(queue.slice(0,3).map(film => film.ticket)).toEqual(['0','2','1']);
    expect(new Set(queue.map(film => film.ticket)).size).toBe(films.length);
    expect(queue.length).toBe(films.length);
});

test('only explicit local full matches enter the episode list', () => {
    const html = [
        '<section><h1>Internal</h1><video src="/archive/test.mp4"></video></section>',
        '<section data-full-match hidden><h1>Game</h1><video controls src="/archive/game.mp4"></video></section>',
        '<section data-full-match><h1>Invalid</h1><video src="/archive/../draft.mp4"></video></section>',
    ].join('');
    expect([...featuredMatches(html)]).toEqual([['archive/game','Game']]);
});
