import { it, expect } from 'vitest';
import { cards, requestFor, settle, type Round } from './studio-five';
import { callMatch, evidence, possibleWinners, matchPattern } from './studio-five-producer';

it('selects on legal outcomes and keeps the setup independent of the sealed bids', () => {
    const rounds: Round[] = [];
    const deck = [...cards, 6];
    for (const [prize, blue, gold] of [
        [1, 4, 3],
        [3, 6, 5],
        [5, 5, 6],
        [2, 2, 4],
    ]) {
        rounds.push(settle(prize, [blue, gold], rounds, deck));
    }
    expect(possibleWinners(rounds, 4).sort()).toEqual([-1, 1]);
    const blueWins = [...rounds, settle(4, [3, 2], rounds, deck)];
    const goldWins = [...rounds, settle(4, [1, 2], rounds, deck)];
    const reversed = blueWins.map((round) => ({ ...round, moves: [...round.moves].reverse() }));
    expect(matchPattern(blueWins)).toBe(matchPattern(reversed));
    expect(matchPattern(blueWins)).not.toBe(matchPattern([...reversed.slice(0, 4), blueWins[4]]));
    expect(evidence(blueWins)).toMatchObject({ bothCanWin: true, changes: 2, ties: 0 });
    for (const analysis of [false, true]) {
        const blue = callMatch(blueWins, analysis);
        const gold = callMatch(goldWins, analysis);
        expect(blue.slice(0, 9)).toEqual(gold.slice(0, 9));
        expect(blue[9]).toBe('Blue wins, 8 to 7.');
        expect(gold[9]).toBe('Gold wins, 11 to 4.');
    }
});

it('carries ties until a winner, then clears the pot', () => {
    const history: Round[] = [];
    for (const [prize, a, b] of [
        [2, 3, 4],
        [4, 5, 5],
        [1, 6, 6],
        [5, 4, 3],
        [3, 2, 1],
    ]) {
        history.push(settle(prize, [a, b], history, [...cards, 6]));
    }
    expect(history.map((r) => r.pot)).toEqual([2, 4, 5, 10, 3]);
    expect(history.at(-1)?.scores).toEqual([13, 2]);
    expect(history[0].scores).toEqual([0, 2]);
});
it('prevents reuse, invalid plays and repeated prizes', () => {
    const history = [settle(2, [3, 4], [])];
    expect(() => settle(1, [3, 2], history)).toThrow();
    expect(() => settle(2, [4, 2], history)).toThrow();
    expect(() => settle(1, [6, 2], history)).toThrow();
    expect(requestFor(1, 1, history, 42).choices).toEqual([1, 2, 3, 5]);
    expect(requestFor(0, 1, history, 42).choices).toEqual([1, 2, 4, 5]);
});
it('leaves the last pot unclaimed on a tie', () => {
    const history: Round[] = [];
    for (const n of cards) history.push(settle(n, [n, n], history));
    expect(history.at(-1)?.scores).toEqual([0, 0]);
    expect(history.at(-1)?.pot).toBe(15);
});
