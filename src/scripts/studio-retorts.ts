import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

interface TranscriptEvent {
    type: string;
    seq: number;
    visibility?: { scope: string };
    data: { playerId?: string; text?: string; voterId?: string; choice?: string };
}

function terms(text: string) {
    return new Set(text.toLowerCase().match(/[a-z]{5,}/g) ?? []);
}

// Look for an opponent picking up unusual language. A shared term is a lead,
// never evidence by itself that the second speaker is responding to the first.
export function rankRetorts(events: TranscriptEvent[]) {
    const lines = events.flatMap(({ type, visibility, seq, data }) => {
        if (visibility?.scope !== 'public' || type !== 'player.spoke' || !data.playerId || !data.text) return [];
        return [{ seq, player: data.playerId, text: data.text }];
    });
    const vocabulary = lines.map(line => terms(line.text));
    const occurrences = new Map<string, number>();
    for (const words of vocabulary) {
        for (const word of words) occurrences.set(word, (occurrences.get(word) ?? 0) + 1);
    }
    const candidates = [];
    for (const [index, setup] of lines.entries()) {
        for (let distance = 1; distance <= 4 && index + distance < lines.length; distance++) {
            const reply = lines[index + distance];
            if (setup.player === reply.player) continue;
            const shared = [...vocabulary[index]].filter(word =>
                vocabulary[index + distance].has(word) && occurrences.get(word)! <= 3
            );
            if (!shared.length) continue;
            const specificity = shared.reduce((sum, word) => sum + word.length / occurrences.get(word)!, 0);
            const score = specificity / Math.sqrt(distance) / Math.max(1, reply.text.length / 130);
            const ballot = events.find(event =>
                event.seq > reply.seq && event.visibility?.scope === 'public' &&
                event.type === 'vote.cast' && event.data.voterId === reply.player &&
                event.data.choice === setup.player
            );
            candidates.push({ setup, reply, shared, distance, score, votedAgainstSpeaker: ballot?.seq });
        }
    }
    // Prioritize a visible consequence. Agreement followed by a hostile ballot
    // can also be interesting, so don't infer sentiment or motives here.
    return candidates.sort((a, b) =>
        Number(b.votedAgainstSpeaker !== undefined) - Number(a.votedAgainstSpeaker !== undefined) ||
        b.score - a.score
    );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');
    const version = hash(readFileSync(new URL(import.meta.url)));
    const folder = 'exports/studio/retorts/' + version;
    mkdirSync(folder, { recursive: true });
    for (const file of readdirSync('data/games').filter(name => /^[a-f0-9-]{36}\.json$/.test(name))) {
        const bytes = readFileSync('data/games/' + file);
        const game = JSON.parse(bytes.toString());
        if (file !== game.id + '.json') continue;
        const ranked = rankRetorts(game.events);
        const record = { source: game.id, version, sourceHash: hash(bytes), abstained: !ranked.length, ranked };
        writeFileSync(folder + '/' + record.sourceHash + '.json', JSON.stringify(record, null, 2));
        const top = ranked[0];
        console.log(file.slice(0, 8), ranked.length, top?.setup.seq, top?.reply.seq, top?.votedAgainstSpeaker);
    }
}
