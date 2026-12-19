import { expect, it } from 'vitest';
import { delayedHits } from './studio-delayed.ts';

const first = {team:'blue' as const, seq:1, intended:['X'], guesses:['Z'], clue:'A'};
const second = {...first,seq:2,guesses:['W'],clue:'B'};
const hit = {...first,seq:3,intended:['Y'],guesses:['X'],clue:'C'};

it('finds a delayed hit even if the replay arrives out of order', () => {
    expect(delayedHits([hit,first,second])).toMatchObject([{word:'X',references:[1,2],hit:3,actualClue:'C'}]);
});

it('rejects immediate success, a hit by the other side, or another intended guess', () => {
    expect(delayedHits([first,{...second,guesses:['X']},hit])).toEqual([]);
    expect(delayedHits([first,second,{...hit,team:'red'}])).toEqual([]);
    expect(delayedHits([first,second,{...hit,intended:['X']}])).toEqual([]);
});
