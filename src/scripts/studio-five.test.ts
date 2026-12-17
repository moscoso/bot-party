import { it, expect } from 'vitest';
import { cards, requestFor, settle, type Round } from './studio-five';
import {
    callMatch,
    evidence,
    possibleWinners,
    matchPattern,
    spendingCall,
    strategyStory,
} from './studio-five-producer';

it('detects the cost of an early lead without conditioning on the unseen last moves', () => {
    const deck = [...cards, 6];
    const before: Round[] = [];
    for (const [prize, blue, gold] of [
        [4, 4, 3],
        [2, 6, 2],
        [3, 5, 5],
        [1, 3, 6],
    ]) {
        before.push(settle(prize, [blue, gold], before, deck));
    }
    for (const bids of [
        [1, 4],
        [2, 1],
        [1, 1],
    ]) {
        const game = [...before, settle(5, bids, before, deck)];
        expect(strategyStory(game)).toEqual({ lead: 6, seat: 1, card: 4, opposing: 2 });
        expect(
            strategyStory(game.map((r) => ({ ...r, moves: [...r.moves].reverse(), scores: [...r.scores].reverse() }))),
        ).toBeUndefined();
    }
    expect(strategyStory(before)).toBeUndefined();
});

it('connects an expensive win with a lost pot only after both hands resolve', () => {
    for (const seat of [0, 1]) {
        const order = (moves: number[]) => (seat ? moves.reverse() : moves);
        const deck = [...cards, 6];
        const prior = settle(1, order([6, 4]), [], deck);
        const next = (moves: number[]) => settle(5, order(moves), [prior], deck);
        expect(spendingCall(prior, next([3, 5]))).toBe(
            seat
                ? 'Gold spent a six on one point. Blue just took 5!'
                : 'Blue spent a six on one point. Gold just took 5!',
        );
        expect(spendingCall(prior, next([3, 3]))).toBeNull();
        expect(spendingCall(prior, next([5, 3]))).toBeNull();
        expect(spendingCall(settle(1, [6, 6], [], deck), next([3, 5]))).toBeNull();
    }
});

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
