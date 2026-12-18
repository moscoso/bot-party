import { test, expect } from 'vitest';
import { screeningOrder } from './studio-screening-order.ts';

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
