import assert from 'node:assert/strict';
import { cameraRanges } from './studio-shot-holds.ts';

// A cutaway inside a short shot can leave flashes at either end. Match the
// entire original camera range when the gesture stays inside that range.
export function coverClaimShot<T extends {eye:number[];aim:number[]}>(
    original:T[], candidate:T[],
) {
    const start = candidate.findIndex((frame,index)=>frame!==original[index]);
    const shot = cameraRanges(original).find(range=>range.from<=start && start<range.until);
    assert(shot && candidate.slice(shot.until).every((frame,i)=>frame===original[shot.until+i]));
    const reference = candidate[start];
    return candidate.map((frame,index)=>{
        if (index<shot.from || index>=shot.until || frame!==original[index]) return frame;
        return {...frame,eye:reference.eye,aim:reference.aim};
    });
}

interface Word {text:string;startMs:number}

export function twoClaims(words: Word[], x:number) {
    function mark(name:string) {
        const word = words.find(token=>token.text===name);
        assert(word, 'Missing recorded word '+name);
        return word.startMs/1000;
    }
    const first = mark('Seer');
    const second = mark('Robber');
    const finish = mark('Clean.');
    assert(first<second && second<finish);
    return (time:number) => {
        if (time<first-.45 || time>finish+.93) return;
        const pulse = (at:number,width:number) => Math.exp(-(((time-at)/width)**2));
        // The Seer sits to the right, the claimed Robber to the left.
        // Turn toward each, then bring the same hand back to the chest on "me".
        const side = time<(first+second)/2+.39 ? 1 : -1;
        const beat = side===1 ? first : second;
        const offer = pulse(beat+.24,.34);
        const chest = pulse(beat+1.02,.32);
        const close = pulse(finish+.22,.29);
        const gaze = pulse(first+.16,.47)-pulse(second+.16,.47);
        return {
            look:gaze, yaw:.48*gaze, nod:.16*chest+.23*close,
            lean:.28+.55*offer-.39*close, lift:.05+.13*offer,
            gesture:{
                side, weight:Math.min(1,offer+chest),
                to:[x+side*(.81-.68*chest),-.72,.74-.17*chest], roll:1.12,
            },
        };
    };
}
