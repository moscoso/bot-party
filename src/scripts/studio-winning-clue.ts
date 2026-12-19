export interface RaceScene {
    seq: number;
    team: 'red' | 'blue';
    intended: string[];
    clue: string;
    guess: string;
    outcome: string;
    start: number;
    after: {red:number; blue:number};
}

// Require the same seat pair, target and a verified winning point.
// This identifies a coincidence, not knowledge carried between turns.
export function winningCallback(scenes: RaceScene[]) {
    const win = scenes.at(-1);
    if (!win || win.outcome !== 'correct' || win.after[win.team] !== 0 ||
        !win.intended.includes(win.guess)) return;
    const attempts = scenes.filter(s => s.team === win.team && s.seq < win.seq && s.intended.includes(win.guess));
    const miss = attempts.find(s => s.outcome === 'neutral' && s.guess === win.clue);
    if (!miss) return;
    const setup = attempts.filter(s => s.seq < miss.seq).at(-1);
    return {setup,miss,win};
}

export function callbackCall(scenes:RaceScene[]) {
    const story = winningCallback(scenes);
    if (!story) return;
    const {setup,miss,win} = story;
    const start = setup && miss.start - setup.start <= 7 ? setup.start : miss.start;
    const team = win.team === 'red' ? 'Red' : 'Blue';
    const target = win.guess.toLowerCase();
    const word = win.clue.toLowerCase();
    const calls: Array<{at:number; text:string; events:number[]; direction:string}> = [];
    function cue(at:number,text:string,events:number[],direction:string) {
        calls.push({at:at-start,text,events,direction});
    }
    if (setup && start === setup.start) {
        cue(start+0.12,team+' needs '+target+'. Watch the guesses.',[setup.seq],'Quick and curious.');
    }
    cue(miss.start+1.48,word+'? Close. No point.',[miss.seq],'Amused, short pause after the first word.');
    const pressure = scenes.find(s => s.seq > miss.seq && s.after[win.team] === 1 && win.start-s.start >= 7);
    if (pressure && pressure.start-miss.start >= 4) {
        cue(pressure.start+1.5,team+' needs one more. Still looking for '+target+'.',[pressure.seq,win.seq],'Build tension.');
    }
    const previous = scenes.at(-2)!;
    if (previous.after.red === 1 && previous.after.blue === 1 && previous.start-miss.start > 8) {
        cue(previous.start+1.48,'One each!',[previous.seq],'Quick and excited.');
    }
    cue(win.start+0.1,'Wait. '+word+'?',[win.seq],'A flicker of recognition.');
    cue(win.start+2.05,'The wrong guess just became the winning clue!',[miss.seq,win.seq],'A delighted sports call.');
    return {start,calls,story};
}

