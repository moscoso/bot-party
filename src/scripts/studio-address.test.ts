import { expect, it } from 'vitest';
import { findAddress } from './studio-address.ts';

const text = 'I stayed home. East, where were you?';
const event = {seq:3,type:'player.spoke',visibility:{scope:'public'},data:{playerId:'West',to:'East',text}};
const cue = {start:1,end:6,duration:5,refs:[3],role:'West',text};
const cast = ['West','East'];
const pcm = Buffer.alloc(6*16000,8);
pcm.fill(0,2.6*16000,3.2*16000);

it('uses the actual pause and returns an absolute performance time',()=>{
    const shot = findAddress(event,cue,cast,pcm);
    expect(shot?.onset).toBeCloseTo(3.2);
    expect(shot?.listener).toBe('East');
});

it('abstains on private events, mismatched captions, references and unknown seats',()=>{
    expect(findAddress({...event,visibility:{scope:'private'}},cue,cast,pcm)).toBeUndefined();
    expect(findAddress(event,{...cue,text:'Different'},cast,pcm)).toBeUndefined();
    expect(findAddress(event,{...cue,refs:[4]},cast,pcm)).toBeUndefined();
    expect(findAddress(event,cue,['West'],pcm)).toBeUndefined();
});

it('does not manufacture a timing from missing audio or uninterrupted delivery',()=>{
    expect(findAddress(event,cue,cast,Buffer.alloc(0))).toBeUndefined();
    expect(findAddress(event,cue,cast,Buffer.alloc(pcm.length,8))).toBeUndefined();
});
