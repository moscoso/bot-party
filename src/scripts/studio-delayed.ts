import { recurringTargets } from './studio-targets.ts';

type Turn = Parameters<typeof recurringTargets>[0][number];

interface GuessTurn extends Turn {
    guesses: string[];
}

// A later hit can explain why an earlier clue is worth replaying.
// This records the coincidence without inferring what the guesser remembered.
export function delayedHits(turns: GuessTurn[]) {
    const ordered = [...turns].sort((a, b) => a.seq - b.seq);
    return recurringTargets(ordered).flatMap(target => {
        const last = target.references.at(-1)!;
        const hit = ordered.find(turn => turn.seq > last && turn.team === target.team &&
            !turn.intended.includes(target.word) && turn.guesses.includes(target.word));
        if (!hit || ordered.some(turn => turn.seq < hit.seq && turn.guesses.includes(target.word))) return [];
        return [{...target, hit:hit.seq, actualClue:hit.clue, newTargets:hit.intended}];
    });
}

interface ReplayEvent {
    seq: number;
    type: string;
    visibility?: {scope: string};
    data: Omit<Turn, 'seq'> & {guess?: string; guesses?: string[]};
}

export function latePayoffs(events: ReplayEvent[]) {
    return delayedHits(events.filter(event => event.type === 'codenames.turn' &&
        event.visibility?.scope === 'public' && Array.isArray(event.data.intended))
        .map(({seq,data}) => ({...data, seq, guesses:data.guesses ?? (data.guess ? [data.guess] : [])})));
}
