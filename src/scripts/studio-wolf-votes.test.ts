import { expect, it } from 'vitest';
import { findWolfVotes } from './studio-wolf-votes.ts';

const visibility = {scope: 'public'};
const speech = {type: 'player.spoke', seq: 1, visibility, data: {playerId: 'A', text: 'B is the wolf!'}};
const vote = {type: 'vote.cast', seq: 2, visibility, data: {voterId: 'A', choice: 'B', ballot: 'final'}};
const actor = {type: 'player.revealed', seq: 3, visibility, data: {playerId: 'A', role: 'Werewolf', detail: 'dealt Drunk'}};
const target = {type: 'player.revealed', seq: 4, visibility, data: {playerId: 'B', team: 'village'}};

it('keeps context misses below sentence matches and records the role change', () => {
    const other = {...speech, seq: 0, data: {playerId:'A', text:'B is here. No wolves remain.'}};
    const rows = findWolfVotes([other, speech, vote, actor, target]);
    expect(rows.map(row => row.statement)).toEqual([1,0]);
    expect(rows[0]).toMatchObject({changed:true, sameSentence:true, actorReveal:3, targetReveal:4});
    expect(rows[1].sameSentence).toBe(false);
});

it('requires all four public events and rejects a later speech or partial name', () => {
    const events = [speech, vote, actor, target];
    for (const hidden of events) {
        expect(findWolfVotes(events.map(event => event === hidden ?
            {...event, visibility:{scope:'players'}} : event))).toEqual([]);
    }
    expect(findWolfVotes([{...speech,seq:5}, vote, actor, target])).toEqual([]);
    expect(findWolfVotes([{...speech,data:{playerId:'A',text:'B-2 is a wolf'}},vote,actor,target])).toEqual([]);
});
