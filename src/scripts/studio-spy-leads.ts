interface Seat {
    id: string;
    name: string;
    provider: string;
}
interface Exchange {
    asker: string;
    askerId: string;
    target: string;
    targetId: string;
    question: string;
    answer: string;
}
interface Archive {
    gameId: string;
    players: Seat[];
    turns: Exchange[];
    winner: string;
    endReason: string;
}

// Legacy archives use numbered public exchanges, not the modern event stream.
// Do not copy the player objects. They contain private role assignments.
export function spyLead(source: string, game: Archive) {
    if (
        !/^game-\d+$/.test(source) ||
        game.gameId !== source ||
        !Array.isArray(game.turns) ||
        !game.turns.length ||
        !Array.isArray(game.players) ||
        game.players.length < 3 ||
        !['spy', 'civilians'].includes(game.winner)
    )
        return;
    const seats = new Map<string, string>();
    for (const player of game.players) {
        if (!player.id || !player.name || !player.provider || player.provider === 'demo' || seats.has(player.id))
            return;
        seats.set(player.id, player.name);
    }
    const conflicts: number[] = [];
    for (const [index, turn] of game.turns.entries()) {
        if (
            seats.get(turn.askerId) !== turn.asker ||
            seats.get(turn.targetId) !== turn.target ||
            typeof turn.question !== 'string' ||
            typeof turn.answer !== 'string' ||
            !turn.question.trim() ||
            !turn.answer.trim()
        )
            return;
        // A name at the start of the question may contradict the logged respondent.
        const named = turn.question.match(/^(?:(?:hey|yo|so)\s*,?\s+)?([\w-]+),/i)?.[1];
        if (named && named !== turn.target && [...seats.values()].includes(named)) conflicts.push(index + 1);
    }
    const caught = game.endReason === 'Spy was caught but correctly guessed the location!';
    const mistaken =
        /^Civilians convicted .+ but the spy was .+!$/.test(game.endReason) ||
        game.endReason === 'Wrong person accused';
    const missed =
        game.endReason === 'Spy guessed wrong!' || game.endReason === "Spy was caught and couldn't guess the location!";
    if (
        game.winner === 'spy'
            ? !caught && !mistaken && game.endReason !== 'Spy correctly guessed the location!'
            : !missed
    )
        return;
    const turn = mistaken || caught || missed ? game.turns.length : 1;
    const exchange = game.turns[turn - 1];
    return {
        source,
        turn,
        turns: game.turns.length,
        conflicts,
        premise: caught
            ? 'They catch the spy and still lose'
            : mistaken
              ? 'The wrong player takes the blame'
              : missed
                ? 'The spy misses the location'
                : 'The spy names the place',
        line: exchange.asker + ' → ' + exchange.target + '  “' + exchange.question + '”  “' + exchange.answer + '”',
        test: mistaken
            ? 'Can viewers spot the bluff before the accusation? Compare a known spy with a delayed reveal.'
            : 'Compare the last exchange with and without a callback to an earlier clue. Avoid attributing motives.',
        outcome: game.endReason,
    };
}
