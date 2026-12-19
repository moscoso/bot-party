interface BallotRecord {
    seats: { id: string; model: string }[];
    events: {
        type: string;
        visibility: { scope: string };
        data: { ballot?: string; voterId?: string; choice?: string };
    }[];
}

/** Only describe a complete split. Missing ballots and singletons cannot establish agreement. */
export function opposingBallots(game: BallotRecord) {
    const seats = new Map(game.seats.map((s) => [s.id, s.model]));
    const groups = new Map<string, { target: string; voters: string[] }>();
    const seen = new Set<string>();
    for (const event of game.events) {
        if (event.type !== 'vote.cast' || event.visibility.scope !== 'public' || event.data.ballot !== 'final')
            continue;
        const { voterId, choice } = event.data;
        if (!voterId || !choice || seen.has(voterId)) return;
        const model = seats.get(voterId);
        if (!model || !seats.has(choice) || model === seats.get(choice)) return;
        seen.add(voterId);
        const group = groups.get(model) ?? { target: choice, voters: [] };
        if (group.target !== choice) return;
        group.voters.push(voterId);
        groups.set(model, group);
    }
    if (seen.size !== game.seats.length || groups.size !== 2) return;
    const sides = [...groups].map(([model, group]) => ({
        model,
        target: group.target,
        voters: group.voters.sort(),
    }));
    if (sides[0].voters.length < 2 || sides[0].voters.length !== sides[1].voters.length) return;
    return sides.sort((a, b) => a.target.localeCompare(b.target));
}
