import { it, expect } from 'vitest';
import { discoverDissent, researchDesk } from './studio-desk';

function event(seq: number, type: string, data: Record<string, string | string[]>, scope = 'public') {
    return { seq, type, data, visibility: { scope } };
}
const votes = ['A', 'B', 'C'].map((voterId, index) =>
    event(index + 3, 'vote.cast', { voterId, ballot: 'final', choice: index ? 'A' : 'B' }),
);
const speech = event(1, 'player.spoke', { playerId: 'A', text: 'Hear me out.' });
const reveal = event(6, 'player.revealed', { playerId: 'A', role: 'Villager', team: 'village' });
const ending = event(7, 'game.ended', { winningTeams: ['werewolf'] });

it('only proposes closing arguments supported by public votes and a subsequent reveal', () => {
    const hidden = event(2, 'player.spoke', { playerId: 'A', text: 'private' }, 'private');
    const leads = discoverDissent('fixture', [speech, hidden, ...votes, reveal, ending]);
    expect(leads[0].line).toBe('Hear me out.');
    expect(leads[0].evidence).toEqual([1, 3, 4, 5, 6, 7]);
    expect(discoverDissent('fixture', [hidden, ...votes, reveal, ending])).toEqual([]);
    expect(discoverDissent('fixture', [speech, ...votes, reveal])).toEqual([]);
    expect(discoverDissent('fixture', [speech, ...votes, votes[0], reveal, ending])).toEqual([]);
});

it('uses a rolling 24 hour period and distinguishes production from screening', () => {
    const now = Date.parse('2026-12-17T02:00:00Z');
    const trial = { started: '2026-12-16T23:00:00Z', id: 'x', asset: 'example', stage: 'report', seconds: 23 };
    const result = researchDesk(
        [trial, { ...trial, id: 'y', started: '2026-12-16T01:00:00Z' }, { ...trial, id: 'z', stage: 'failed' }],
        'nonexistent-fixture',
        now,
    );
    expect(result.lastDay).toMatchObject({ renders: 1, failed: 1, seconds: 23 });
    expect(result.pendingReviews).toEqual(['x', 'y']);
});

import { spyLead } from './studio-spy-leads';

it('flags misaddressed public questions without copying private seats or inventing an answerer', () => {
    const source = 'game-1234';
    const game = {
        gameId: source,
        players: ['GPT', 'Gemini', 'Claude'].map((name) => ({ id: name, name, provider: 'local', role: 'SECRET' })),
        turns: [
            {
                asker: 'GPT',
                askerId: 'GPT',
                target: 'Claude',
                targetId: 'Claude',
                question: 'Hey, Gemini, what happened?',
                answer: 'Nothing.',
            },
        ],
        winner: 'spy',
        endReason: 'Wrong person accused',
    };
    const lead = spyLead(source, game);
    expect(lead?.conflicts).toEqual([1]);
    expect(lead?.line).toContain('GPT → Claude');
    expect(JSON.stringify(lead)).not.toContain('SECRET');
    expect(spyLead(source, { ...game, winner: 'civilians' })).toBeUndefined();
    expect(spyLead('game-1235', game)).toBeUndefined();
    game.turns[0].targetId = 'Gemini';
    expect(spyLead(source, game)).toBeUndefined();
});
