import { latePayoffs } from './studio-delayed.ts';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRng } from '../engine/rng.ts';
import { makeBoard, hiddenWords, clueProblem, other, reveal, remaining } from '../games/codenames/rules.ts';
import { winningCallback, type RaceScene } from './studio-winning-clue.ts';
import { STANDARD_WORDS } from '../games/codenames/words.ts';
import { publicRetries } from './studio-retries.ts';

const directory = 'exports/studio/local-play/' + Number(process.argv[2]) + '/';
const read = (key:string) => JSON.parse(readFileSync(directory + key + '.json','utf8'));
const plan = read('plan');
const game = read('game');
const ranking = read('ranking');
assert.equal(plan.selector, '1410d270faeaa63796cfaa785055d120096037dccf7014358c0456e36fbf2643');
assert.equal(plan.selector, ranking.selector);
assert.equal(plan.seed, game.seed);
assert.equal(plan.seed, Number(process.argv[2]));
assert.equal(game.model, plan.model);
assert.equal(game.calls, ranking.calls);
assert.equal(game.tokens, ranking.tokens);
assert.equal(game.selector,plan.selector);
assert.equal(game.delayedSelector,plan.delayedSelector);
game.events.forEach((event:{seq:number;visibility:{scope:string}},index:number) => {
    assert.equal(event.seq,index+1);
    assert.equal(event.visibility.scope,'public');
});
assert.deepEqual(publicRetries(game.events), ranking.ranked);
if (plan.delayedSelector) {
    const current = createHash('sha256').update(readFileSync('src/scripts/studio-delayed.ts')).digest('hex');
    assert.equal(plan.delayedSelector,current);
    assert.equal(ranking.delayedSelector,current);
    assert.deepEqual(ranking.delayed,latePayoffs(game.events));
}
const board = makeBoard(STANDARD_WORDS, createRng(plan.seed));
const [initial, ...rest] = game.events;
assert.deepEqual(initial.data.words,hiddenWords(board));
const result = rest.pop();
assert.equal(result.type,'codenames.result');
let team = board.first;
let winner;
const scenes: RaceScene[] = [];
const clues = new Set<string>();
for (const event of rest) {
    assert.equal(event.type,'codenames.turn');
    assert.equal(event.visibility.scope,'public');
    assert.equal(winner, undefined);
    const {clue, intended, guess, outcome} = event.data;
    assert.equal(event.data.team,team);
    assert.equal(clueProblem(clue,board),null);
    assert(!clues.has(clue));
    clues.add(clue);
    assert.equal(intended.length,1);
    assert(board.cards.some(card => card.word === intended[0] && !card.revealed && card.color === team));
    const actual = reveal(board,guess,team);
    assert.equal(actual.outcome,outcome);
    scenes.push({seq:event.seq, team, clue, intended, guess, outcome, start:0,
        after:{red:remaining(board,'red'), blue:remaining(board,'blue')}});
    winner = actual.winner;
    team = other(team);
}
assert(winner);
assert.equal(result.data.winner,winner);
if (plan.winningSelector) {
    const hash = createHash('sha256').update(readFileSync('src/scripts/studio-winning-clue.ts')).digest('hex');
    assert.equal(plan.winningSelector, hash);
    assert.equal(ranking.winningSelector, hash);
    const story = winningCallback(scenes);
    assert.deepEqual(ranking.winningEvents, story ? [story.miss.seq, story.win.seq] : []);
}
console.log({seed:plan.seed, turns:rest.length, winner, ranked:ranking.ranked.length, tokens:game.tokens});
