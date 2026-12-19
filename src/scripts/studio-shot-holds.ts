interface CameraFrame {
    eye:number[];
    aim:number[];
}

// Estimate the horizontal field of the 40 mm table camera at head height.
// Reserve the opening of a buried turn for its speaker and closest neighbour.
export function restoreSpeaker<T extends CameraFrame>(
    frames:T[], fps:number, seats:number[], turns:{start:number;end:number;x:number}[],
) {
    const result = frames.slice();
    const repairs = [];
    for (const turn of turns) {
        const from = Math.ceil(turn.start*fps);
        const until = Math.min(Math.ceil(turn.end*fps),frames.length);
        const shots = frames.slice(from,until);
        if (!shots.length) continue;
        const visible = shots.filter(frame=>Math.abs(frame.aim[0]-turn.x)<Math.abs(frame.eye[1])*.42);
        if (visible.length>=shots.length*.4) continue;
        const neighbour = seats.filter(x=>x!==turn.x).sort((a,b)=>Math.abs(a-turn.x)-Math.abs(b-turn.x))[0];
        if (neighbour===undefined) continue;
        const middle = (turn.x+neighbour)/2;
        const earliest = from+Math.ceil(shots.length*.55);
        const next = cameraRanges(frames).find(range=>range.from>=earliest && range.from<=until-fps);
        const end = next?.from ?? until;
        for (let i=from;i<end;i++) {
            result[i] = {...frames[i],eye:[middle*.85,-5.48,1.84],aim:[middle,-.24,1.13]};
        }
        repairs.push({from,end,until,visibleBefore:visible.length});
    }
    return {frames:result,repairs};
}

// After a reaction has registered, include the speaker and listener together.
// This lens fits three consecutive seats. Leave opposite ends to a wider setup.
export function shareLongReactions<T extends CameraFrame>(
    frames:T[], fps:number, speakerAt:(index:number)=>number | undefined, spacing:number,
) {
    const result = frames.slice();
    for (const {from,until} of cameraRanges(frames)) {
        const speaker = speakerAt(from);
        const listener = frames[from].aim[0];
        if (speaker === undefined || Math.abs(Math.abs(speaker-listener)-2*spacing)>.01) continue;
        let end = from;
        while (end<until && speakerAt(end)===speaker) end++;
        const start = from+Math.round(2.5*fps);
        if (end-start<2*fps) continue;
        const middle = (speaker+listener)/2;
        for (let index=start;index<end;index++) {
            result[index] = {...frames[index],eye:[middle,-6.42,1.94],aim:[middle,-.24,1.09]};
        }
    }
    return result;
}

export function cameraRanges(frames:CameraFrame[]) {
    const cuts:number[] = [];
    for (const [i,frame] of frames.entries()) {
        const previous = frames[i-1];
        if (!previous || Math.abs(frame.aim[0]-previous.aim[0])>.2 ||
            Math.abs(frame.eye[1]-previous.eye[1])>.2) cuts.push(i);
    }
    return cuts.map((from,i)=>({from,until:cuts[i+1] ?? frames.length}));
}

// A rapid series of names can redirect every listener while the camera
// stays on the argument. Change the camera only, preserving every pose.
export function holdCamera<T extends CameraFrame>(frames:T[],minimumFrames:number) {
    const ranges = cameraRanges(frames);
    const stable = ranges.filter(r=>r.until-r.from>=minimumFrames);
    if (!stable.length) return frames;
    return frames.map((frame,index)=>{
        const next = stable.find(r=>r.until>index);
        if (next && next.from<=index) return frame;
        const prior = stable.filter(r=>r.until<=index).at(-1);
        const usePrior = prior && (!next || index-prior.until<next.from-index);
        const source = frames[usePrior ? prior.until-1 : next!.from];
        return {...frame,eye:source.eye,aim:source.aim};
    });
}
