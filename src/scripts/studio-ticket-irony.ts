interface PublicEvent {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: {
        president?: string;
        chancellor?: string;
        ja?: string[];
        nein?: string[];
        round?: number;
        elected?: boolean;
        playerId?: string;
        voterId?: string;
        reason?: string;
        text?: string;
        policy?: string;
        how?: string;
        role?: string;
    };
}
export interface Replay {
    id: string;
    gameType: string;
    events: PublicEvent[];
    seats: { id: string; model: string }[];
}

// Look for an honest voter who opposed a friendly ticket and backed two opponents.
// This describes hindsight irony only. A red outcome can happen to honest players.
export function missedTickets(game: Replay) {
    if (game.gameType !== 'secret-hitler') return [];
    const events = game.events.filter((e) => e.visibility.scope === 'public');
    const result = events.find((e) => e.type === 'game.ended');
    if (!result) return [];
    const roles: Record<string, string> = {};
    for (const event of events) {
        if (event.type === 'player.revealed' && event.data.playerId && event.data.role && event.seq < result.seq)
            roles[event.data.playerId] = event.data.role.toLowerCase();
    }
    const elections = events.filter((e) => e.type === 'secret-hitler.government' && e.seq < result.seq);
    const leads = [];
    for (const rejected of elections) {
        const first = rejected.data;
        if (
            first.elected !== false ||
            ![first.president, first.chancellor].every((id) => id && roles[id] === 'liberal')
        )
            continue;
        for (const accepted of elections) {
            const second = accepted.data;
            if (accepted.seq <= rejected.seq || !second.elected || !second.president || !second.chancellor)
                continue;
            if (roles[second.president] !== 'fascist' || roles[second.chancellor] !== 'hitler') continue;
            for (const voter of first.nein ?? []) {
                if (roles[voter] !== 'liberal' || !second.ja?.includes(voter)) continue;
                leads.push({ voter, rejected: rejected.seq, accepted: accepted.seq, result: result.seq });
            }
        }
    }
    return leads;
}
