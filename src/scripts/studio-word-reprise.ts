import assert from 'node:assert/strict';
import type { WordCue } from './studio-word-match.ts';

// Return an editorial insert separate from the immutable sequence of game actions.
export function reprise(cues:WordCue[], first:number, second:number, fps:number) {
    const setup = cues.find(cue=>cue.refs[0]===first);
    const payoff = cues.find(cue=>cue.refs[0]===second);
    assert(setup && payoff && setup.end<payoff.start && setup.role===payoff.role);
    assert(setup.show && setup.reveal?.outcome==='neutral' && payoff.reveal?.outcome==='correct');
    const start = payoff.start;
    const duration = Math.floor((setup.end-setup.start)*fps)/fps;
    assert(duration>setup.show-setup.start);
    const replay = {start,end:start+duration,duration:setup.duration,role:setup.role,
        file:setup.file,text:setup.text,refs:setup.refs,team:setup.team,round:setup.round,clue:setup.clue,
        original:setup.start,hit:start+setup.show-setup.start,word:setup.reveal.word};
    const shifted = cues.map(cue=>{
        if (cue.start<start) return cue;
        return {...cue,start:cue.start+duration,end:cue.end+duration,
            show:cue.show===undefined ? undefined : cue.show+duration};
    });
    return {replay,shifted,duration};
}
