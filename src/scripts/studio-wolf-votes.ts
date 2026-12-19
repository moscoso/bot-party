import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

interface Event {
    type: string;
    seq: number;
    visibility?: { scope: string };
    data: {
        playerId?: string;
        voterId?: string;
        choice?: string;
        ballot?: string;
        text?: string;
        team?: string;
        role?: string;
        detail?: string;
    };
}

// A named player and a wolf reference can belong to different clauses.
// The vote corroborates the target, but a producer must still check the wording.
export function findWolfVotes(events: Event[]) {
    const audience = events.filter(event => event.visibility?.scope === 'public');
    const reveals = audience.filter(event => event.type === 'player.revealed');
    const leads = [];
    for (const vote of audience) {
        if (vote.type !== 'vote.cast' || vote.data.ballot !== 'final') continue;
        const { voterId, choice } = vote.data;
        if (!voterId || !choice || choice === voterId) continue;
        const after = reveals.filter(event => event.seq > vote.seq);
        const actor = after.find(event => event.data.playerId === voterId);
        const target = after.find(event => event.data.playerId === choice);
        if (actor?.data.role !== 'Werewolf' || target?.data.team !== 'village') continue;
        const changed = /^dealt (?!Werewolf$).+/.test(actor.data.detail ?? '');
        for (const event of audience) {
            if (event.type !== 'player.spoke' || event.data.playerId !== voterId || event.seq >= vote.seq) continue;
            const line = event.data.text ?? '';
            const tokens = line.split(/[^a-zA-Z0-9-]+/);
            if (!tokens.includes(choice) || !/\b(?:were)?wol(?:f|ves)\b/i.test(line)) continue;
            const sameSentence = line.split(/[.!?]/).some(sentence =>
                sentence.split(/[^a-zA-Z0-9-]+/).includes(choice) && /\b(?:were)?wol(?:f|ves)\b/i.test(sentence));
            leads.push({
                voterId, choice, statement: event.seq, vote: vote.seq, actorReveal: actor.seq,
                targetReveal: target.seq, changed, sameSentence,
                score: 4 * Number(changed) + 2 * Number(sameSentence) + Number(/\bvote\b/i.test(line)),
            });
        }
    }
    return leads.sort((a,b) => b.score - a.score || a.statement - b.statement);
}

export function scanWolfVotes(directory: string) {
    const selector = createHash('sha256').update(readFileSync(import.meta.filename)).digest('hex');
    const rows = [];
    for (const file of readdirSync(directory).sort()) {
        if (!/^[a-f0-9-]{36}\.json$/.test(file)) continue;
        const bytes = readFileSync(join(directory, file));
        const game = JSON.parse(bytes.toString('utf8'));
        if (game.gameType !== 'onuw' || file !== game.id + '.json' ||
            !game.seats?.length || game.seats.some((seat: {provider:string}) => seat.provider === 'demo')) continue;
        rows.push({source: String(game.id), digest: createHash('sha256').update(bytes).digest('hex'),
            leads: findWolfVotes(game.events)});
    }
    return {selector, rows};
}
