import { expect, it } from 'vitest';
import { actingQueue, recordActingNote, leastMovement, quietPassages } from './studio-episode-motion.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { coverClaimShot, twoClaims } from './studio-two-claims.ts';

it('covers a whole shot without replacing poses or crossing the next cut',()=>{
    const source = [0,1,1,1,1,2].map((x,i)=>({eye:[0,-5,1],aim:[x,0,1],pose:i}));
    const changed = source.slice();
    changed[2] = {...source[2],eye:[0,-8,2],aim:[0,0,1]};
    const result = coverClaimShot(source,changed);
    expect(result.map(frame=>frame.eye[1])).toEqual([-5,-8,-8,-8,-8,-5]);
    expect(result.map(frame=>frame.pose)).toEqual([0,1,2,3,4,5]);
    changed[5] = {...source[5]};
    expect(()=>coverClaimShot(source,changed)).toThrow();
});
import { challengePose } from './studio-challenge-pose.ts';

const cues = [
    {role:'Host',start:0,duration:6,refs:[1]},
    {role:'A',start:6,duration:5,refs:[2]},
    {role:'B',start:12,duration:3,refs:[3]},
];

it('advances only the reviewed window and reopens it for a different cut',()=>{
    const root = mkdtempSync(join(tmpdir(),'studio-motion-'));
    const scan = {
        asset:'archive/example',key:'a'.repeat(64),hash:'b'.repeat(64),probe:'example',
        passages:[],ranked:leastMovement(Array(90).fill(.1),cues),
    };
    try {
        expect(()=>recordActingNote(root,scan,2,7,11,'keep','Not enough coverage')).toThrow();
        expect(()=>recordActingNote(root,scan,99,5,11,'keep','Different speech')).toThrow();
        const note = ()=>recordActingNote(root,scan,2,5,11,'keep','The pause pays off.');
        note();
        expect(note).toThrow();
        expect(actingQueue(root,scan).pending).toHaveLength(0);
        expect(actingQueue(root,{...scan,key:'c'.repeat(64)}).pending).toHaveLength(1);
    } finally {
        rmSync(root,{recursive:true,force:true});
    }
});

it('frames the two claims in order and stops before the next sentence',()=>{
    const pose = twoClaims([{text:'Seer',startMs:2000},{text:'Robber',startMs:4000},
        {text:'Clean.',startMs:6000}],0);
    expect(pose(2.2)?.gesture.side).toBe(1);
    expect(pose(4.2)?.gesture.side).toBe(-1);
    expect(pose(6.22)?.nod).toBeGreaterThan(.2);
    expect(pose(7)).toBeUndefined();
});

it('ranks complete dialogue windows without leaking across turns or into narration',()=>{
    const changes = Array(90).fill(0);
    changes.fill(.4,36,42);
    changes.fill(.2,42,66);
    expect(leastMovement(changes,cues)).toMatchObject([{start:7,end:11,role:'A',refs:[2]}]);
    expect(leastMovement(changes.slice(0,59),cues)).toEqual([]);
    expect(quietPassages([{start:2,end:8},{start:10,end:13}],cues))
        .toEqual([{start:6,end:8,seconds:2,role:'A',refs:[2]}]);
});

it('retains other actors and lets the listener react after the pointing gesture',()=>{
    const neutral = {yaw:0,look:0,lean:0,shock:0,slump:0,blink:0,lift:0,nod:0};
    const actors = [{...neutral,gesture:{weight:0}},neutral,neutral];
    expect(challengePose(actors,0,1,-1)).toBe(actors);
    expect(challengePose(actors,0,1,3)).toBe(actors);
    const start = challengePose(actors,0,1,.05);
    const later = challengePose(actors,0,1,.48);
    expect(start[0]).toMatchObject({gesture:{weight:.94}});
    expect(later[1].shock).toBeGreaterThan(start[1].shock);
    expect(later[2]).toBe(actors[2]);
    expect(actors[0]).toMatchObject({gesture:{weight:0}});
});
