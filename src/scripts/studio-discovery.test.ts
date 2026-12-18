import { describe, expect, it } from 'vitest';
import { findReversal, matchingClaims, type PublicEvent } from './studio-discovery';

describe('matching public claims', () => {
	function fixture() {
		const peek = speech(2, 'Bea', 'Blue, red, blue.');
		peek.data.label = 'about the peek';
		const draw = speech(4, 'Cy', 'I drew LFL, then discarded.');
		const ballot: PublicEvent = {
			seq: 6,
			type: 'vote.cast',
			visibility: { scope: 'public' },
			data: { voterId: 'Cy', reason: 'Bea’s peek contradicts my next draw.' },
		};
		return [ballot, draw, peek];
	}
	it('finds the public sequence in event order without assuming a particular color pattern', () => {
		expect(matchingClaims(fixture())).toEqual([{ peek: 2, draw: 4, ballot: 6 }]);
	});
	it('requires every source to be public', () => {
		for (const index of [0, 1, 2]) {
			const events = fixture();
			events[index].visibility.scope = 'private';
			expect(matchingClaims(events)).toEqual([]);
		}
	});
	it('rejects an actual mismatch, a different voter and a superseded draw', () => {
		const events = fixture();
		events[1].data.text = 'I drew FFL.';
		expect(matchingClaims(events)).toEqual([]);
		const other = fixture();
		other[0].data.voterId = 'Al';
		expect(matchingClaims(other)).toEqual([]);
		expect(matchingClaims([...fixture(), speech(5, 'Cy', 'I drew FFF.')])).toEqual([]);
	});
});

function speech(seq: number, playerId: string, text: string, to?: string): PublicEvent {
	return {
		seq,
		type: 'player.spoke',
		visibility: { scope: 'public' },
		data: { playerId, text, to, label: to && 'executes ' + to },
	};
}

const events: PublicEvent[] = [
	speech(1, 'Al', 'I discarded the Liberal.'),
	speech(2, 'Bea', 'Al, why did you discard that?'),
	speech(3, 'Cy', 'I disagree.'),
	speech(4, 'Bea', 'Cy, execution is next.'),
	speech(5, 'Cy', 'Goodbye Bea', 'Bea'),
	speech(6, 'Dee', 'That discard by Al was strange.', 'Al'),
	...['Al', 'Bea', 'Cy'].map((playerId, index) => ({
		seq: index + 7,
		type: 'player.revealed',
		visibility: { scope: 'public' },
		data: { playerId },
	})),
];

describe('retaliation story discovery', () => {
	it('links public dialogue without hardcoded seats or event IDs', () => {
		expect(findReversal('sample', events)).toEqual({
			source: 'sample',
			confession: 1,
			protest: 2,
			threat: 4,
			retaliation: 5,
			payoff: 6,
			reveals: [7, 8, 9],
		});
	});
	it('rejects a private admission, missing reveal or unrelated elimination', () => {
		for (const seq of [1, 4, 6, 9]) {
			expect(
				findReversal(
					'sample',
					events.map((e) => (e.seq === seq ? { ...e, visibility: { scope: 'private' } } : e)),
				),
			).toBeUndefined();
		}
		expect(
			findReversal(
				'sample',
				events.map((e) => (e.seq === 6 ? speech(6, 'Dee', 'discard', 'Cy') : e)),
			),
		).toBeUndefined();
	});
});
