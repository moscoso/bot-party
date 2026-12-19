import { expect, it } from 'vitest';
import { adviceLeads, directedSplits, matchingVoteAlternative } from './studio-advice.ts';

it('requires a direct request and two different votes, even on a tied ballot',()=>{
    const tie = ['B','A','B','A'];
    // A cannot switch to a vote for A. Use two other leaders in this fixture.
    const choices = ['C','D','D','C'];
    const request = 'Last chance. B, we vote together. Don’t split.';
    expect(directedSplits(game(request,choices),seats)[0].ifMatched.eliminated).toEqual(['D']);
    expect(directedSplits(game(request,tie),seats)).toEqual([]);
    expect(directedSplits(game('D, we vote together.',choices),seats)).toEqual([]);
    expect(directedSplits(game('He said B, we vote together.',choices),seats)).toEqual([]);
    expect(directedSplits(game('B, D, we vote together.',choices),seats)).toEqual([]);
});

const seats = ['A', 'B', 'C', 'D'];
const visibility = {scope:'public'};
it('changes just one simultaneous vote and accounts for both tied leaders',()=>{
    const events = game('Vote together',['B','A','A','B']);
    const result = matchingVoteAlternative(events,seats,'C','D');
    expect(result?.actual.eliminated).toEqual(['A','B']);
    expect(result?.ifMatched).toEqual({counts:{A:1,B:3,C:0,D:0},eliminated:['B']});
    expect(matchingVoteAlternative(events,seats,'C','A')).toEqual(result && {...result,partner:'A'});
    expect(matchingVoteAlternative(events,seats,'A','B')).toBeNull();
    expect(matchingVoteAlternative(events,seats,'C','B')).toBeNull();
    expect(matchingVoteAlternative(events.slice(1,4),seats,'C','D')).toBeNull();
});

it('does not eliminate everyone with one vote each',()=>{
    const result = matchingVoteAlternative(game('Spread',['B','C','D','A']),seats,'C','D');
    expect(result?.actual.eliminated).toEqual([]);
    expect(result?.ifMatched.eliminated).toEqual(['A']);
});
function game(text: string, choices = ['B','A','A','A']) {
    const counts = Object.fromEntries([...new Set(choices)].map(id => [id, choices.filter(x => x === id).length]));
    return [
        {seq:1,visibility,type:'player.spoke',data:{playerId:'A',text}},
        ...seats.map((voterId,index) => ({seq:index+2,visibility,type:'vote.cast',
            data:{voterId,ballot:'final',choice:choices[index]}})),
        {seq:6,visibility,type:'vote.tallied',data:{ballot:'final',counts}},
    ];
}

it('checks both vote distribution and directed advice against the public tally', () => {
    expect(adviceLeads(game('Spread the votes'),seats)?.[0].peak).toBe(3);
    expect(adviceLeads(game('Vote for D!'),seats)?.[0].advice).toBe('D');
    expect(adviceLeads(game('Never vote D'),seats)).toEqual([]);
    expect(adviceLeads(game('Do not split your votes'),seats)).toEqual([]);
});

it('distinguishes a direct request from a reminder about another speaker', () => {
    const tie = ['B','A','B','A'];
    expect(adviceLeads(game('You said vote together.',tie),seats)).toEqual([]);
    expect(adviceLeads(game('Don’t split.',tie),seats)?.[0].tied).toBe(true);
});

it('abstains on missing, private, duplicate or disputed ballots', () => {
    const events = game('Vote B');
    expect(adviceLeads(events.slice(0,-1),seats)).toBeNull();
    expect(adviceLeads([...events,events[2]],seats)).toBeNull();
    expect(adviceLeads(events.map(e => e.seq===2 ? {...e,visibility:{scope:'players'}} : e),seats)).toBeNull();
    expect(adviceLeads(events.map(e => e.seq===2 ? {...e,data:{...e.data,choice:'C'}} : e),seats)).toBeNull();
});
