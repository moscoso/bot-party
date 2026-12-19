import assert from 'node:assert/strict';
import type { WordCue } from './studio-word-match.ts';

interface PublicEvent {
    type:string;
    seq:number;
    visibility:{scope:string};
    data:{playerId?:string;text?:string};
}

// Compare every public turn and tile in order. Final scores alone can hide
// an omitted pass, an invented utterance, or a skipped neutral selection.
export function auditWordMatch(events:PublicEvent[],board:string[],cues:WordCue[]) {
    const audience = events.filter(event=>event.visibility.scope==='public');
    const speeches = audience.filter(event=>event.type==='player.spoke');
    const turns = cues.filter(cue=>cue.role!=='Host');
    assert.deepEqual(turns.map(cue=>[cue.refs[0],cue.role,cue.text]),
        speeches.map(event=>[event.seq,event.data.playerId,event.data.text]));
    const choices = turns.filter(cue=>cue.reveal);
    assert.deepEqual(choices.map(cue=>[cue.refs[1],cue.reveal]),
        audience.filter(event=>event.type==='codenames.reveal').map(event=>[event.seq,event.data]));
    const available = new Set(board);
    assert.equal(available.size,board.length);
    let end = 0;
    for (const cue of cues) {
        assert.equal(cue.start,end);
        assert(cue.duration>0 && cue.end>=cue.start+cue.duration);
        end = cue.end;
        if (!cue.reveal) continue;
        assert(available.delete(cue.reveal.word),'Unknown or repeated selection');
        assert(cue.show!==undefined && cue.show>=cue.start+cue.duration && cue.show<end);
    }
    return {speeches:speeches.length,choices:choices.length,unselected:available.size,end};
}
