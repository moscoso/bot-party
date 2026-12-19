type Team = 'blue' | 'red';
interface Turn {
    seq: number;
    team: Team;
    clue: string;
    intended: string[];
}
export function recurringTargets(turns: Turn[]) {
    const history = new Map<string, Turn[]>();
    for (const turn of turns) {
        for (const word of new Set(turn.intended)) {
            const key = turn.team + '/' + word;
            const list = history.get(key) ?? [];
            if (!list.some((t) => t.seq === turn.seq)) list.push(turn);
            history.set(key, list);
        }
    }
    return [...history.entries()]
        .map(([key, list]) => ({
            word: key.split('/')[1],
            team: list[0].team,
            clues: list.map((t) => t.clue),
            references: list.map((t) => t.seq),
        }))
        .filter((row) => row.clues.length >= 2)
        .sort((a, b) => b.clues.length - a.clues.length);
}
