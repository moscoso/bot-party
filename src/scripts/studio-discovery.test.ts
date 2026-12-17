import { describe, expect, it } from 'vitest';
import { findReversal, type PublicEvent } from './studio-discovery';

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
