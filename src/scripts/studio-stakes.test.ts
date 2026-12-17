import { expect, it } from 'vitest';
import { stakesTrial } from './studio-stakes';
import { settle, type Round } from './studio-five';

const evidence = 'a'.repeat(24);
const parent = { id: 'test', asset: 'match/five-series-9-rivals', impact: 1, hypothesis: 'test' };
function match() {
    const deck = [1, 2, 3, 4, 5, 6];
    const history: Round[] = [];
    for (const [prize, ...moves] of [
        [1, 4, 3],
        [3, 6, 5],
        [5, 5, 6],
        [2, 2, 4],
        [4, 3, 2],
    ]) {
        history.push(settle(prize, moves, history, deck));
    }
    return {
        deck,
        history,
        source: 'fixture',
        timeline: [{ t: 0, duration: 5, round: 0, take: 0, caption: 'rules', reveal: false }],
    };
}

it('uses only the pre-bid position for an audience teaser even when a different bid loses', () => {
    const film = match();
    const first = stakesTrial(parent, film, evidence);
    expect(first?.asset).toBe('match/five-series-9-stakes');
    film.history[4] = settle(4, [1, 2], film.history.slice(0, 4), film.deck);
    expect(stakesTrial(parent, film, evidence)).toEqual(first);
});

it('skips decided games, unsupported formats, short openings and invalid evidence', () => {
    const film = match();
    expect(stakesTrial(parent, film, '')).toBeUndefined();
    expect(stakesTrial({ ...parent, asset: 'match/office-plain' }, film, evidence)).toBeUndefined();
    expect(stakesTrial(parent, { ...film, timeline: [] }, evidence)).toBeUndefined();
    film.history[3].scores = [1, 10];
    expect(stakesTrial(parent, film, evidence)).toBeUndefined();
    film.history[3].scores = [4, 7];
    film.history[3].moves = [3, 2];
    film.history[0].moves = [4, 1];
    expect(stakesTrial(parent, film, evidence)).toBeUndefined();
});
