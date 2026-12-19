import { expect, it } from 'vitest';
import { ballotActing } from './studio-ballot-acting.ts';

const seats = Array.from({length:4},(_,index)=>Object.freeze({
    index, voice:0, active:false, yaw:0, look:0, lean:0, slump:0, pride:0, shock:0,
    lift:0, nod:0, blink:0,
}));
const pose = (time:number) => ballotActing(seats,time,6.54,11.4);

it('keeps the public performance silent and in seat order',()=>{
    for (let frame=0;frame<90;frame++) {
        const actors = pose(frame/5);
        expect(actors.map(actor=>actor.index)).toEqual([0,1,2,3]);
        expect(actors.every(actor=>actor.voice===0 && !actor.active)).toBe(true);
        expect(actors.every(actor=>Object.values(actor).every(value=>
            typeof value==='boolean' || Number.isFinite(value)))).toBe(true);
    }
});

it('lets the objection precede the answer and keeps the cost visible after the win',()=>{
    expect(pose(2)[3].lift).toBeGreaterThan(pose(2)[2].lift);
    expect(pose(8)[2].lift).toBeGreaterThan(pose(8)[3].lift);
    expect(pose(8)[1].slump).toBeGreaterThan(.5);
    expect(pose(14)[0].lift).toBeGreaterThan(.5);
    expect(pose(17)[0].lift).toBe(0);
    expect(pose(17)[0].slump).toBeGreaterThan(.7);
    expect(pose(17)[2].slump).toBeGreaterThan(.7);
});
