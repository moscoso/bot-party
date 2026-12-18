import { describe, expect, it } from 'vitest';
import { seerRetort } from './studio-retort.ts';
import type { DuelGame } from './studio-duel-search.ts';

function match(): DuelGame {
    const remarks = ["I'm Seer.", 'I’m the Seer.', 'I was dealt Seer.', 'I’m Seer.', "A's story was said three times."];
    return {
        id: 'test', gameType: 'onuw', seats: [],
        events: remarks.map((text, seq) => ({
            type: 'player.spoke', seq, visibility: { scope: 'public' },
            data: { text, playerId: seq === 4 ? 'B' : 'A' },
        })),
    };
}

describe('repeated public claims', () => {
    it('keeps contrary evidence when the speaker understates the count', () => {
        expect(seerRetort(match())?.examples).toEqual([0, 1, 2, 3]);
    });
    it('excludes private and later remarks', () => {
        const game = match();
        game.events[0].visibility.scope = 'private';
        game.events[3].seq = 6;
        expect(seerRetort(game)).toBeUndefined();
    });
    it('does not combine different speakers making the same claim', () => {
        const game = match();
        game.events[0].data.playerId = 'B';
        game.events[2].data.playerId = 'C';
        expect(seerRetort(game)).toBeUndefined();
    });
});
