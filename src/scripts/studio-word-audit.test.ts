import { expect, it } from 'vitest';
import { reprise } from './studio-word-reprise.ts';
import { auditWordMatch } from './studio-word-audit.ts';

const visibility = {scope:'public'};
const reveal = {word:'STONE',team:'blue',color:'neutral',outcome:'neutral',remaining:{blue:2,red:3}};
const events = [
    {seq:1,type:'player.spoke',visibility,data:{playerId:'A',text:'A stone.'}},
    {seq:2,type:'codenames.reveal',visibility,data:{...reveal,playerId:'A'}},
    {seq:3,type:'player.spoke',visibility:{scope:'private'},data:{playerId:'B',text:'Hidden'}},
];
const turn = {role:'A',text:'A stone.',refs:[1,2],file:'fixture',start:0,end:3,duration:2,
    round:1,clue:'ROCK',team:'blue',reveal:events[1].data as typeof reveal,show:2.2};

it('keeps replayed footage separate from scored selections', () => {
    const hit = { ...turn, refs: [5, 6], start: 10, show: 12, end: 13,
        reveal: { ...turn.reveal, word: 'SLATE', outcome: 'correct' } };
    const original = [turn, hit];
    const snapshot = structuredClone(original);
    const edit = reprise(original, 1, 5, 5);
    expect(original).toEqual(snapshot);
    expect(edit.shifted).toEqual([turn, { ...hit, start: 13, show: 15, end: 16 }]);
    expect(edit.replay.refs).toEqual([1, 2]);
    expect(() => reprise(original, 5, 1, 5)).toThrow();
    expect(() => reprise([turn, { ...hit, role: 'B' }], 1, 5, 5)).toThrow();
});

it('checks the public event sequence and preserves neutral selections',()=>{
    expect(auditWordMatch(events,['STONE','OTHER'],[turn])).toEqual({
        speeches:1,choices:1,unselected:1,end:3,
    });
    expect(()=>auditWordMatch(events,['STONE'],[])).toThrow();
    expect(()=>auditWordMatch(events,['STONE'],[{...turn,text:'Invented'}])).toThrow();
    expect(()=>auditWordMatch(events,['STONE'],[{...turn,show:1.5}])).toThrow();
    expect(()=>auditWordMatch(events,['STONE'],[{...turn,refs:[1,3]}])).toThrow();
    expect(()=>auditWordMatch(events,['OTHER'],[turn])).toThrow();
});
