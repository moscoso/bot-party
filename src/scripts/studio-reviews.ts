import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

interface Production {
    asset: string;
    sha256: string;
}

export function screeningEvidence(directory: string, production: Production, root = 'exports/studio') {
    function load(name: string) {
        const file = join(directory, name);
        if (!existsSync(file)) return;
        try {
            const record = JSON.parse(readFileSync(file, 'utf8'));
            if (record?.productionPath !== root + '/' + production.asset + '.mp4') return;
            const legacy = name === 'independent.json' && !record.hash && record.scores?.performances === null;
            if (!legacy && (!production.sha256 || record.hash !== production.sha256)) return;
            if (!record.windows?.length || !record.verdict || !record.limitations || !record.scores) return;
            const visual = legacy || name === 'visual-only.json';
            if (visual && ['performances', 'sound', 'sync'].some((key) => record.scores[key] != null)) return;
            if (!visual && !['performances', 'sound'].some((key) => Number.isFinite(record.scores[key]))) return;
            const suggestions = [record.recommendations].flat().filter((value) => typeof value === 'string');
            return {
                visual,
                legacy,
                verdict: String(record.verdict),
                limitations: String(record.limitations),
                recommendations: suggestions,
                weaknesses: [record.weaknesses].flat().filter((value) => typeof value === 'string'),
                clockMismatch: Date.parse(record.reviewedAtUtc) > statSync(file).mtimeMs + 60000,
            };
        } catch {
            // A reviewer may still be writing. Recheck on the next poll.
            return;
        }
    }
    const original = load('independent.json');
    const visualReview = load('visual-only.json') ?? (original?.visual ? original : undefined);
    const review = load('audiovisual.json') ?? (original?.visual ? undefined : original);
    return { review, visualReview };
}
