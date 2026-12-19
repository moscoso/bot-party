import { expect,it } from 'vitest';
import { winningCallback, type RaceScene } from './studio-winning-clue.ts';

const miss:RaceScene = {seq:2,team:'blue',intended:['CASTLE'],clue:'DEFEND',guess:'TOWER',
    outcome:'neutral',start:0,after:{blue:1,red:2}};
const win:RaceScene = {...miss,seq:6,clue:'TOWER',guess:'CASTLE',outcome:'correct',
    start:10,after:{blue:0,red:1}};

it('matches a neutral guess that later supplies the winning clue', () => {
    expect(winningCallback([miss,win])).toMatchObject({miss,win});
});

it('requires the same team and target, a missed word, and an actual win', () => {
    expect(winningCallback([{...miss,team:'red'},win])).toBeUndefined();
    expect(winningCallback([{...miss,intended:['CROWN']},win])).toBeUndefined();
    expect(winningCallback([{...miss,outcome:'correct'},win])).toBeUndefined();
    expect(winningCallback([miss,{...win,after:{blue:1,red:1}}])).toBeUndefined();
    expect(winningCallback([miss,{...win,seq:1}])).toBeUndefined();
});
