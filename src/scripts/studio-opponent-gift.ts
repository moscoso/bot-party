import type { RaceScene } from './studio-winning-clue.ts';

export function opponentGifts<T extends RaceScene>(scenes: T[]) {
    const ordered = [...scenes].sort((a,b) => a.seq - b.seq);
    return ordered.flatMap((gift, index) => {
        if (gift.outcome !== 'opponent') return [];
        const recipient = gift.team === 'blue' ? 'red' as const : 'blue' as const;
        const prior = ordered.slice(0,index);
        if (prior.some(turn => turn.guess === gift.guess)) return [];
        const attempts = prior.filter(turn => turn.team === recipient && turn.intended.includes(gift.guess));
        if (attempts.length < 2) return [];
        return [{gift, attempts, recipient, tied:gift.after.blue === gift.after.red}];
    }).sort((a,b) => Number(b.tied)-Number(a.tied) || b.attempts.length-a.attempts.length);
}

export function giftCall(scenes: (RaceScene & {duration:number})[]) {
    const story = opponentGifts(scenes)[0];
    if (!story?.tied) return;
    const {gift, recipient, attempts} = story;
    const team = recipient === 'red' ? 'Red' : 'Blue';
    const rival = recipient === 'red' ? 'Blue' : 'Red';
    const target = gift.guess.toLowerCase();
    const selected = [...attempts.slice(-3), ...scenes.filter(scene => scene.seq >= gift.seq)];
    const calls = [
        {at:0.05,text:team+' needs '+target+'.',events:[selected[0].seq],direction:'Expectant.'},
        {at:2.4,text:'Still looking for '+target+'.',events:[selected[1].seq],direction:'Dry.'},
        {at:attempts.slice(-3).length*2.5+0.1,text:'Later, '+rival+' tries for '+gift.intended[0].toLowerCase()+'.',
            events:[gift.seq],direction:'Quick.'},
        {at:attempts.slice(-3).length*2.5+2.1,text:target+'! '+team+' finally got it. From '+rival+'!',
            events:[gift.seq],direction:'Delighted surprise.'},
    ];
    const last = selected.at(-1)!;
    if (last.after[recipient] === 0 && last.seq > gift.seq+1) {
        calls.push({at:attempts.slice(-3).length*2.5+6+last.start-gift.start-gift.duration+1.25,
            text:'And '+team+' wins!',events:[last.seq],direction:'Punchy.'});
    }
    return {story,selected,calls};
}
