import { expect, it } from 'vitest';
import { discoverDissent } from './studio-desk';
import { audition, referenceCheck } from './studio-dissent';

function event(seq: number, type: string, data: Record<string, string | string[]>, scope = 'public') {
    return { seq, type, data, visibility: { scope } };
}

const source = '12345678-1234-1234-1234-123456789abc';
const election = [
    event(1, 'player.spoke', { playerId: 'A', to: 'B', label: 'nominates B', text: 'B: a clean record.' }),
    event(2, 'player.reacted', { playerId: 'C', to: 'A', text: 'No thanks.' }),
    event(3, 'player.reacted', { playerId: 'C', to: 'A', text: 'secret' }, 'private'),
    ...['A','B','C'].map((voterId, i) => event(4+i, 'vote.cast', {
        voterId, ballot: 'election-2', choice: i === 2 ? 'Nein' : 'Ja!', reason: 'Vote reason '+voterId,
    })),
    event(7, 'player.revealed', { playerId: 'B', role: 'Hitler', team: 'fascist' }),
    event(8, 'player.revealed', { playerId: 'A', role: 'Fascist', team: 'fascist' }),
    event(9, 'game.ended', { winningTeams: ['fascist'], reason: 'Hitler (B) was elected Chancellor' }),
];

it('casts a public nomination, one objection and the applicant’s ballot separately from the host', () => {
    const lead = discoverDissent(source, election)[0];
    const script = audition(lead, election);
    expect(script.lines.map(line => line[4])).toEqual([0,1,2,5]);
    expect(JSON.stringify(script)).not.toContain('secret');
    expect(script.votes.map(vote=>vote.voter)).toEqual(['A','B','C']);
    expect(() => audition({...lead,line:'fabricated'}, election)).toThrow();
    expect(() => audition({...lead,evidence:[3]}, election)).toThrow();
});

it('allows the second reveal only when the reference has a public role reveal', () => {
    const lead = discoverDissent(source, election)[0];
    expect(referenceCheck(lead,election)).toEqual({officer:'A',eventId:8});
    const hidden = election.map(e => e.seq === 8 ? {...e,visibility:{scope:'private'}} : e);
    expect(referenceCheck(lead,hidden)).toBeUndefined();
    expect(discoverDissent(source,election.filter(e=>e.seq!==2))).toHaveLength(0);
});
