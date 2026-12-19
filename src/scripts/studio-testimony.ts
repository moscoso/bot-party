import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

interface PublicEvent {
    type: string;
    seq: number;
    visibility?: { scope: string };
    data: {
        playerId?: string;
        text?: string;
        target?: string;
        wasHitler?: boolean;
        voterId?: string;
        choice?: string;
        ballot?: string;
        role?: string;
        team?: string;
    };
}

// Find an accuser who was targeted before the suspect's public reveal.
// A named mention is a lead, never proof that the speaker voted that way.
export function testimony(events: PublicEvent[]) {
    const publicEvents = events.filter((e) => e.visibility?.scope === 'public');
    const results: Array<{
        statement: number;
        target: number;
        reveal: number;
        witness: string;
        suspect: string;
        shot: boolean;
        confirmed: boolean;
        vote: number | null;
        score: number;
    }> = [];
    for (const reveal of publicEvents) {
        const execution = reveal.type === 'secret-hitler.execution';
        if (!execution && reveal.type !== 'player.revealed') continue;
        const suspect = execution ? reveal.data.target : reveal.data.playerId;
        if (!suspect) continue;
        for (const target of publicEvents) {
            if (target.seq >= reveal.seq) continue;
            const shot = target.type === 'secret-hitler.execution';
            if (!shot && !(target.type === 'vote.cast' && target.data.ballot === 'final')) continue;
            const witness = shot ? target.data.target : target.data.choice;
            if (!witness || witness === suspect) continue;
            const candidates = publicEvents.filter(
                (e) =>
                    e.seq < target.seq &&
                    e.type === 'player.spoke' &&
                    e.data.playerId === witness &&
                    e.data.text?.split(/[^a-zA-Z0-9-]+/).includes(suspect),
            );
            const statement = candidates.find((e) =>
                /suspect|suspicious|lying|liar|vote|wolf|bluff|guilty|trust/i.test(e.data.text ?? ''),
            );
            if (!statement || results.some((r) => r.statement === statement.seq && r.reveal === reveal.seq))
                continue;
            const accusation = publicEvents.find(
                (e) =>
                    e.type === 'vote.cast' &&
                    e.data.ballot === 'final' &&
                    e.data.voterId === witness &&
                    e.data.choice === suspect &&
                    e.seq < reveal.seq,
            );
            const confirmed = execution ? reveal.data.wasHitler === true : reveal.data.team === 'werewolf';
            results.push({
                statement: statement.seq,
                target: target.seq,
                reveal: reveal.seq,
                witness,
                suspect,
                shot,
                confirmed,
                vote: accusation?.seq ?? null,
                score: Number(confirmed) * 3 + Number(shot) * 2 + Number(!!accusation),
            });
        }
    }
    return results.sort((a, b) => b.score - a.score || a.statement - b.statement);
}

export function scanTestimony(dir: string) {
    const rows = [];
    for (const file of readdirSync(dir).sort()) {
        if (!/^[a-f0-9-]{36}\.json$/.test(file)) continue;
        const game = JSON.parse(readFileSync(join(dir, file), 'utf8'));
        if (!['onuw', 'secret-hitler'].includes(game.gameType) || file !== game.id + '.json') continue;
        rows.push({ source: game.id, leads: testimony(game.events) });
    }
    return rows;
}
