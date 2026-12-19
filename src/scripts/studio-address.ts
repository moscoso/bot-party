export interface AddressEvent {
    seq:number;
    visibility?:{scope:string};
    type:string;
    data:{playerId:string; to?:string; text:string};
}

export interface AddressCue {
    start:number;
    duration:number;
    end:number;
    role:string;
    text:string;
    refs:number[];
}

// Work only from a public performance. A named question does not establish
// that the addressee answers next or that the speaker is telling the truth.
export function findAddress(event:AddressEvent, cue:AddressCue, cast:string[], pcm:Buffer) {
    if (event.visibility?.scope!=='public' || event.type!=='player.spoke') return;
    const {playerId,to,text} = event.data;
    if (!to || to===playerId || !cast.includes(to) || !cast.includes(playerId)) return;
    if (cue.role!==playerId || cue.text!==text || !cue.refs.includes(event.seq)) return;
    const question = text.trim().split(/(?<=[.!?])\s+/).at(-1)!;
    if (!question.startsWith(to+',') || !question.endsWith('?')) return;
    const prefix = text.slice(0,text.lastIndexOf(question)).trim();
    if (!prefix) return;
    // Long role names take substantially longer to say than short function words.
    const count = (words:string) => words.replace(/[^\p{L}\d]/gu,'').length;
    const predicted = cue.duration*count(prefix)/count(text);
    // Detect contiguous quiet windows in mono signed 16-bit 8 kHz PCM.
    const pauses:{from:number;until:number;score:number}[] = [];
    let silence = 0;
    for (let i=0;i<Math.floor(cue.duration*50);i++) {
        const offset = (Math.round(cue.start*8000)+i*160)*2;
        if (offset+320>pcm.length) return;
        let energy = 0;
        for (let j=0;j<320;j+=2) energy+=Math.abs(pcm.readInt16LE(offset+j));
        if (energy/160<175) {
            silence++;
            continue;
        }
        const until = i/50;
        const from = (i-silence)/50;
        if (silence>=7 && from>.25 && until<cue.duration-.7 && Math.abs(until-predicted)<1.65) {
            pauses.push({from,until,score:Math.min(.7,until-from)-.42*Math.abs(until-predicted)});
        }
        silence=0;
    }
    const best = pauses.sort((a,b)=>b.score-a.score)[0];
    if (!best || best.score<0 || (pauses[1] && best.score-pauses[1].score<.05)) return;
    const onset = cue.start+best.until;
    return {event:event.seq,listener:to,speaker:playerId,question,predicted:cue.start+predicted,
        pauses,onset,start:Math.floor((onset-.15)*24)/24,end:Math.floor(cue.end*24)/24};
}
