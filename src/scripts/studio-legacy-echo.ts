import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

interface Exchange {
    askerId: string;
    targetId: string;
    question: string;
    answer: string;
}

// A different speaker borrowing a concrete word can sound like a trap or a cover story.
// Keep the original turn positions so a producer can check the context before using it.
export function rankEchoes(turns: Exchange[]) {
    const words = (line: string) => new Set(line.toLowerCase().match(/[a-z]{5,}/g) ?? []);
    const lines = turns.flatMap((turn, index) => [
        { turn: index + 1, part: 'question', speaker: turn.askerId, words: words(turn.question) },
        { turn: index + 1, part: 'answer', speaker: turn.targetId, words: words(turn.answer) },
    ]);
    const ranked = lines.flatMap((first, index) => lines.slice(index + 1).flatMap(second => {
        if (first.turn === second.turn || first.speaker === second.speaker) return [];
        const shared = [...first.words].filter(word => second.words.has(word));
        if (!shared.length) return [];
        const score = shared.reduce((total, word) =>
            total + word.length / lines.filter(line => line.words.has(word)).length, 0);
        return [{
            from: [first.turn, first.part], to: [second.turn, second.part], shared, score,
        }];
    }));
    return ranked.sort((a, b) => b.score - a.score);
}

if (import.meta.main) {
    const hash = (body: string) => createHash('sha256').update(body).digest('hex');
    const selector = hash(readFileSync(import.meta.filename, 'utf8'));
    const results = readdirSync('data/games').filter(file => /^game-\d+\.json$/.test(file)).map(file => {
        const body = readFileSync('data/games/' + file, 'utf8');
        return { file, digest: hash(body), ranked: rankEchoes(JSON.parse(body).turns) };
    });
    writeFileSync(process.argv[2], JSON.stringify({ selector, results }, null, 2), { flag: 'wx' });
}
