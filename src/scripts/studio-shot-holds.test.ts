import { expect, it } from 'vitest';
import { cameraRanges, holdCamera, shareLongReactions, restoreSpeaker } from './studio-shot-holds.ts';

it('rescues a buried speaker but leaves a visible turn and the concluding reaction intact',()=>{
    const original = shots(20,12,8);
    const {frames,repairs} = restoreSpeaker(original,5,[0,1.5,4.5],[
        {start:0,end:4,x:0},{start:4,end:8,x:4.5},
    ]);
    expect(repairs).toEqual([{from:20,end:32,until:40,visibleBefore:0}]);
    expect(frames[19]).toBe(original[19]);
    expect(frames[20].aim[0]).toBe(3);
    expect(frames[32]).toBe(original[32]);
    expect(frames.map(f=>f.gesture)).toEqual(original.map(f=>f.gesture));
});

it('includes both players after a long reaction without changing the performance',()=>{
    const frames = shots(48);
    const shared = shareLongReactions(frames,6,()=>3.24,1.62);
    expect(shared[14]).toBe(frames[14]);
    expect(shared[15].aim[0]).toBe(1.62);
    expect(shared.map(frame=>frame.gesture)).toEqual(frames.map(frame=>frame.gesture));
    expect(frames[15].aim[0]).toBe(0);
});

it('skips short replies, host narration and seats outside the lens',()=>{
    const frames = shots(42);
    for (const speaker of [undefined,1.62,4.86]) {
        expect(shareLongReactions(frames,6,()=>speaker,1.62)).toEqual(frames);
    }
    expect(shareLongReactions(frames,6,i=>i<26?3.24:undefined,1.62)).toEqual(frames);
});

function shots(...lengths:number[]) {
    return lengths.flatMap((length,shot)=>Array.from({length},(_,pose)=>({
        eye:[0,-5+pose*.01,2],aim:[shot,0,0],gesture:shot*100+pose,
    })));
}

it('preserves acting and audio timing when a name causes a one-frame cut',()=>{
    const frames = shots(8,1,12);
    const revised = holdCamera(frames,6);
    expect(revised.map(f=>f.gesture)).toEqual(frames.map(f=>f.gesture));
    expect(cameraRanges(revised)).toEqual([{from:0,until:9},{from:9,until:21}]);
    expect(frames[8].aim[0]).toBe(1);
});

it('merges a burst of short shots between longer ones without new cameras',()=>{
    const result = holdCamera(shots(1,10,1,2,1,9,2),6);
    expect([...new Set(result.map(f=>f.aim[0]))]).toEqual([1,5]);
    expect(cameraRanges(result).every(r=>r.until-r.from>=6)).toBe(true);
});

it('leaves the sequence alone when there are no long shots to extend',()=>{
    const frames = shots(1,1,1);
    expect(holdCamera(frames,6)).toEqual(frames);
    expect(holdCamera([],6)).toEqual([]);
});
