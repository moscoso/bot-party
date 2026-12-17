import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Trial {
    id: string;
    asset: string;
    impact: number;
    hypothesis: string;
    after?: string;
    trigger?: string;
}

interface Evidence {
    flags: string[];
}

/** Review text can select a known experiment, never an executable or an output path. */
export function comedyTrials(review: { productionPath?: string; recommendations?: unknown }): Trial[] {
    if (review.productionPath !== 'exports/studio/support/vote.mp4' || !Array.isArray(review.recommendations)) return [];
    const notes = review.recommendations.filter(value => typeof value === 'string').join(' ');
    const trials: Trial[] = [];
    if (/end immediately|hard cut|cut immediately/i.test(notes)) {
        trials.push({
            id: 'hard-stop', asset: 'support/snap', after: 'revote', impact: 10,
            hypothesis: 'End on the refusal. Preserve all sixteen takes and remove the disconnect tone and card.',
        });
    }
    if (/vote.stamp|ballot stamp/i.test(notes)) {
        trials.push({
            id: 'counted-no', asset: 'support/counted', after: 'revote', impact: 9,
            hypothesis: 'Turn the refusal into a recorded vote. Can a visual contradiction beat the hard cut?',
        });
    }
    return trials;
}

interface Direction {
    kind: string;
    note: string;
}

/** Newly available evidence unlocks trials immediately. A calendar date is never a work key. */
export function eligibleTrials(
    slate: Trial[],
    completed: Map<string, Evidence>,
    failed: Set<string>,
    notes: Direction[],
) {
    const ids = new Set<string>();
    for (const trial of slate) {
        if (
            ids.has(trial.id) ||
            !/^[a-z0-9-]+$/.test(trial.id) ||
            !/^(quiz|duel|support|casebook|archive)\/[a-z0-9-]+$/.test(trial.asset)
        ) {
            throw new Error('Invalid or duplicate studio trial');
        }
        ids.add(trial.id);
    }
    return slate
        .filter((trial) => {
            if (completed.has(trial.id) || failed.has(trial.id)) return false;
            if (!trial.after) return true;
            const prior = completed.get(trial.after);
            return !!prior && (!trial.trigger || prior.flags.includes(trial.trigger));
        })
        .map((trial) => {
            const requests = notes.filter((n) => n.kind === 'Experiment' && n.note.toLowerCase().includes(trial.id));
            return { ...trial, priority: trial.impact + requests.length };
        })
        .sort((a, b) => b.priority - a.priority);
}

export function pending(root = 'exports/studio', discoveries: Trial[] = []) {
    const slate: Trial[] = JSON.parse(readFileSync('studio/slate.json', 'utf8'));
    slate.push(...discoveries);
    const review = join(root, 'cycles', 'revote', 'independent.json');
    if (existsSync(review)) {
        try {
            slate.push(...comedyTrials(JSON.parse(readFileSync(review, 'utf8'))));
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
        }
    }
    const completed = new Map<string, Evidence>();
    const failed = new Set<string>();
    for (const trial of slate) {
        if (!/^[a-z0-9-]+$/.test(trial.id)) throw new Error('Invalid trial identifier');
        const directory = join(root, 'cycles', trial.id);
        const report = join(directory, 'report.json');
        if (existsSync(report)) completed.set(trial.id, JSON.parse(readFileSync(report, 'utf8')));
        if (existsSync(join(directory, 'failed.json'))) failed.add(trial.id);
    }
    const feedback = join(root, 'feedback.jsonl');
    const notes = existsSync(feedback)
        ? readFileSync(feedback, 'utf8')
              .split(/\r?\n/)
              .filter(Boolean)
              .map((value) => JSON.parse(value))
        : [];
    return eligibleTrials(slate, completed, failed, notes);
}
