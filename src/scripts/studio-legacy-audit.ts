import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

interface LegacyGame {
    players: { name: string; isSpy: boolean }[];
    turns: { asker: string; target: string; question: string; answer: string }[];
    endReason: string;
}

export function auditExchange(game: LegacyGame) {
    const spies = game.players.filter(player => player.isSpy);
    if (spies.length !== 1) throw new Error('Expected exactly one spy');
    const spy = spies[0].name;
    const candidates = [];
    const warnings = [];
    for (const [index, turn] of game.turns.entries()) {
        const position = index + 1;
        // Only flag direct forms of address. A third-person mention is not evidence of a mismatch.
        const addressed = turn.question.match(/^(?:(?:hey|so|yo),?\s+)?([\w-]+)[,!]/i)?.[1];
        const named = game.players.find(player => player.name.toLowerCase() === addressed?.toLowerCase());
        if (named && named.name !== turn.target) {
            warnings.push({ position, addressed: named.name, recordedResponder: turn.target });
            continue;
        }
        if (turn.target !== spy || turn.asker === spy || !game.endReason.includes('correctly guessed')) continue;
        // Specific questions can give the spy usable information. Length is only a screening proxy.
        candidates.push({ position, wordCount: turn.question.trim().split(/\s+/).length,
            asker: turn.asker, question: turn.question, responder: turn.target, answer: turn.answer,
        });
    }
    return { warnings, candidates: candidates.sort((a, b) => b.wordCount - a.wordCount) };
}

if (import.meta.main) {
    const results = readdirSync('data/games').filter(file => /^game-\d+\.json$/.test(file)).map(file => {
        const game = JSON.parse(readFileSync('data/games/' + file, 'utf8'));
        return { file, ...auditExchange(game) };
    });
    writeFileSync(process.argv[2], JSON.stringify(results, null, 2), { flag: 'wx' });
}
