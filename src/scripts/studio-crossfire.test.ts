import { expect, test } from 'vitest';
import { findBallotCallbacks } from './studio-crossfire.ts';
import type { DuelGame } from './studio-duel-search.ts';

function fixture(): DuelGame {
	const events = [
		['player.spoke', { playerId: 'Alice', text: 'Check my badge.' }],
		['player.reacted', { playerId: 'Bob', to: 'Alice', text: 'Forged badge!' }],
		['vote.cast', { voterId: 'Bob', choice: 'Alice', reason: 'Forged badge.' }],
		['game.ended', {}],
	] as const;
	return {
		id: 'example',
		gameType: 'fixture',
		seats: ['Alice', 'Bob'].map((id) => ({ id, model: 'fixture' })),
		events: events.map(([type, data], seq) => ({ type, data, seq, visibility: { scope: 'public' } })),
	};
}

test('links a specific public reply to the reacting seat’s next ballot', () => {
	expect(findBallotCallbacks(fixture())).toEqual([
		{ seq: [0, 1, 2], shared: ['forged', 'badge'], score: 7 },
	]);
});

test.each([0, 1, 2, 3])('abstains when evidence at %i is private', (index) => {
	const game = fixture();
	game.events[index].visibility.scope = 'private';
	expect(findBallotCallbacks(game)).toEqual([]);
});

test('cannot cherry-pick a later vote or count a seat name as evidence', () => {
	const game = fixture();
	game.events[1].data.text = 'Alice forged it!';
	game.events.splice(2, 0, {
		...game.events[2],
		data: { voterId: 'Bob', choice: 'Alice', reason: 'Alice' },
	});
	expect(findBallotCallbacks(game)).toEqual([]);
});
