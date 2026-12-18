import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { screeningEvidence } from './studio-reviews.ts';
import { comparisons } from './studio-comparisons.ts';
import { stakesTrial } from './studio-stakes.ts';
import { strategyStory } from './studio-five-producer.ts';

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

interface Screening {
    productionPath?: string;
    recommendations?: unknown;
    weaknesses?: unknown;
}

export function reviewTrials(parent: Trial, review: Screening): Trial[] {
    if (review.productionPath !== 'exports/studio/' + parent.asset + '.mp4') return [];
    if (parent.asset === 'support/vote') return comedyTrials(review).map(trial => ({ ...trial, after: parent.id }));
    const suggestions = [review.recommendations, review.weaknesses]
        .flatMap(value => Array.isArray(value) ? value : [])
        .filter(value => typeof value === 'string').join(' ');
    const trials: Trial[] = [];
    if (parent.asset === 'match/discard-gentle' && /president/i.test(suggestions) &&
        /endorsement|earlier claim/i.test(suggestions)) {
        return [{
            id: 'discard-recall', asset: 'match/discard-recall', after: parent.id, impact: 84,
            hypothesis: 'Identify the presidential power and put the endorsement back on the table at the second reveal. Hold all dialogue and timing fixed.',
        }];
    }
    if (parent.asset === 'archive/seer-216836d8-ballot' &&
        /unique seer|same unique card/i.test(suggestions) && /center|middle/i.test(suggestions)) {
        return [{
            id:'seer-216836d8-double', asset:'archive/seer-216836d8-double', after:'seer-216836d8-seats', impact:55,
            hypothesis:'Can a viewer spot the impossible double claim and understand why GPT-4 used it against the other Seer?',
        }, {
            id:'seer-216836d8-outline', asset:'archive/seer-216836d8-outline', after:'seer-216836d8-double', impact:55,
            hypothesis:'Keep both center positions visible. Does outlining the paddle and the pair make the ballot reversal land?',
        }];
    }
    if (parent.asset === 'match/five-unused' && /preview.{0,32}(accumulating|rising) pot/i.test(suggestions)) {
        return [{
            id: 'pot-preview', asset: 'match/five-preview', after: parent.id, impact: 32,
            hypothesis: 'Show how the pot could grow before the first reveal. Hold the soundtrack, result and ironic unused card fixed.',
        }];
    }
    if (parent.asset === 'coaster/odds' && /tab image|turn-over|visual payoff/i.test(suggestions)) {
        return [{
            id: 'collect-wager', asset: 'coaster/wager', impact: 10, after: parent.id,
            hypothesis: 'Keep the entire short wager. Add the bartender coda and make the tab charge for one bet and one life.',
        }];
    }
    if (parent.asset === 'casebook/sides' && /ballot split/i.test(suggestions)) {
        return [{
            id: 'swing-votes', asset: 'casebook/swing', impact: 10, after: parent.id,
            hypothesis: 'Show the split after the counterclaim. Cut the repeated explanation, retain the taunt and the original versus final role. Test clarity before promotion.',
        }];
    }
    if (parent.asset !== 'casebook/tight') return [];
    if (/verdict|vote reveal/i.test(suggestions)) {
        trials.push({
            id: 'jury-floor', asset: 'casebook/floor', impact: 10, after: parent.id,
            hypothesis: 'Hold the mix constant. Reveal who helped the wolves by flipping all eight ballots to roles.',
        });
    }
    if (/character turn|reaction beat/i.test(suggestions)) {
        trials.push({
            id: 'last-laugh', asset: 'casebook/taunt', impact: 9, after: parent.id,
            hypothesis: 'Restore the witness taunting the wolf before the vote. Does confidence make the defeat hurt?',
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
            !/^(quiz|duel|support|casebook|coaster|match|dissent|archive)\/[a-z0-9-]+$/.test(trial.asset)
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
    const screenings = comparisons(root);
    const streak = join(root, 'cycles', 'word-perfect');
    const note = join(streak, 'producer.json');
    const master = join(streak, 'report.json');
    if (existsSync(note) && existsSync(master) && existsSync(join(root,'cycles','word-race-callback','report.json'))) {
        const feedback = JSON.parse(readFileSync(note, 'utf8'));
        const original = JSON.parse(readFileSync(master, 'utf8'));
        if (feedback.role === 'producer' && feedback.hash && feedback.hash === original.sha256 &&
            Array.isArray(feedback.recommendations) &&
            feedback.recommendations.some((line: unknown) => typeof line === 'string' && /round and ring/i.test(line))) {
            slate.push({
                id: 'word-replay', asset: 'archive/word-replay', after: 'word-perfect', impact: 66,
                hypothesis: 'Does naming both words over a replay clarify the cost of the miss?',
            });
        }
    }
    const discardReview = screenings.find(row =>
        row.ids.includes('discard-cover') && row.ids.includes('discard-feature') &&
        row.votes.some(vote => vote.selected === 'discard-feature' && /context/i.test(vote.recommendation)));
    if (discardReview) {
        slate.push({
            id: 'discard-nomination', asset: 'match/discard-nomination', after: 'discard-verdict', impact: 72,
            hypothesis: 'Does hearing the original nomination explain the bestie joke and the suspicious endorsement?',
        });
        const folder = join(root, 'cycles', 'discard-nomination');
        const notes = join(folder, 'producer.json');
        const report = join(folder, 'report.json');
        if (existsSync(notes) && existsSync(report)) {
            const review = JSON.parse(readFileSync(notes, 'utf8'));
            const prior = JSON.parse(readFileSync(report, 'utf8'));
            if (review.role === 'producer' && review.hash && review.hash === prior.sha256 &&
                Array.isArray(review.recommendations) &&
                review.recommendations.some((note: unknown) => typeof note === 'string' && /both nameplates/i.test(note))) {
                slate.push({
                    id: 'discard-names', asset: 'match/discard-names', after: 'discard-nomination', impact: 73,
                    hypothesis: 'Can we read both seated identities throughout the handoff and hear a clean transition?',
                });
            }
        }
    }
    const suggestion = screenings.find(row =>
        row.ids.includes('side-stack') && row.votes.some(vote =>
            vote.selected === 'side-stack' && /preview/i.test(vote.recommendation)));
    for (const parent of [...slate]) {
        if (!/^[a-z0-9-]+$/.test(parent.id)) throw new Error('Invalid trial identifier');
        const directory = join(root, 'cycles', parent.id);
        const probe = join(directory, 'articulation.json');
        const report = join(directory, 'report.json');
        if (parent.id === 'five-series-4-finish') {
            const strategy = 'five-series-4-strategy';
            const script = join(root, 'match', strategy + '.json');
            const checkpoint = join(root, 'cycles', strategy, 'report.json');
            if (existsSync(checkpoint) && existsSync(script)) {
                const film = JSON.parse(readFileSync(script, 'utf8'));
                if (film.strategy && film.timeline[0].duration > 7) {
                    slate.push({
                        id: 'five-series-4-quick', after: strategy, asset: 'match/five-series-4-quick', impact: 46,
                        hypothesis: 'The introduction holds for over seven seconds. Deal through the rules and replace the first score call with the board. Check comprehension against strategy.',
                    });
                }
            }
        }
        const match = /^five-series-([1-9]\d{0,2})-finish$/.exec(parent.id);
        if (match && Number(match[1]) >= 4 && parent.asset === 'match/' + parent.id && existsSync(report)) {
            const checkpoint = JSON.parse(readFileSync(report, 'utf8'));
            const file = join(root, parent.asset + '.json');
            if (checkpoint.asset === parent.asset && existsSync(file)) {
                const film = JSON.parse(readFileSync(file, 'utf8'));
                const story = film.source === checkpoint.source && strategyStory(film.history);
                if (story) {
                    const id = 'five-series-' + match[1] + '-strategy';
                    slate.push({
                        id, asset: 'match/' + id, after: parent.id, impact: 45,
                        hypothesis: 'Blue led ' + story.lead + '–0 but spent the six. Test contrasting strategies and the cost of that lead. Keep all five simultaneous bids.',
                    });
                }
            }
        }
        const holds = join(directory, 'holds.json');
        if (parent.id === 'office-training' && parent.asset === 'match/office-training') {
            const screening = screenings.find(row => row.ids[0] === 'office-plain' && row.ids[1] === parent.id);
            if (screening?.votes.some(vote => vote.selected === parent.id && !vote.priorExposure &&
                /stamp/i.test(vote.recommendation) && /face/i.test(vote.recommendation))) {
                slate.push({
                    id: 'office-margin', asset: 'match/office-margin', after: parent.id, impact: 47,
                    hypothesis: 'Screening ' + screening.key +
                        ' flagged a covered face. Move both boasts into the margin. Preserve the spoken callback and end stamp.',
                });
            }
        }
        if (/^midway-\d+-rush$/.test(parent.id) && existsSync(report)) {
            const id = parent.id.slice(0, -5);
            const original = screenings.find(row => row.ids[0] === id && row.ids[1] === id + '-inside');
            if (original?.votes.some(vote => !vote.priorExposure && vote.selected === id + '-inside')) {
                slate.push({
                    id: id + '-open', asset: 'match/' + id + '-open', after: parent.id, impact: 46,
                    hypothesis: 'Test the revealed location preference from ' + original.key +
                        ' with the faster dialogue and onscreen clues. Check whether context outweighs the lost mystery.',
                });
            }
        }
        if (suggestion && /^match\/five-series-[1-9]\d{0,2}-rivals$/.test(parent.asset) && existsSync(report)) {
            const file = join(root, parent.asset + '.json');
            const completed = JSON.parse(readFileSync(report, 'utf8'));
            if (completed.asset === parent.asset && existsSync(file)) {
                const film = JSON.parse(readFileSync(file, 'utf8'));
                const trial = film.source === completed.source && stakesTrial(parent, film, suggestion.key);
                if (trial) slate.push(trial);
            }
        }
        if (parent.asset === 'match/office-bonus' && existsSync(report) && existsSync(holds)) {
            const measurement = JSON.parse(readFileSync(holds, 'utf8'));
            const source = JSON.parse(readFileSync(report, 'utf8'));
            if (measurement.probe === 'quiet-hold-v1' && measurement.hash === source.sha256 &&
                source.asset === parent.asset && measurement.windows.some((window: { end: number; seconds: number }) =>
                    window.seconds >= 2 && Math.abs(window.end - source.seconds) < 0.3)) {
                slate.push({
                    id: 'office-stamp', asset: 'match/office-stamp', after: parent.id, impact: 38,
                    hypothesis: 'Keep the final reading time and picture. Does a single rubber stamp sound land the joke better than silence?',
                });
            }
        }
        if (parent.asset === 'duel/fourth' && existsSync(report) && existsSync(holds)) {
            const measurement = JSON.parse(readFileSync(holds, 'utf8'));
            const source = JSON.parse(readFileSync(report, 'utf8'));
            if (measurement.probe === 'quiet-hold-v1' && measurement.hash === source.sha256 &&
                source.asset === parent.asset && source.choices === 1 &&
                measurement.windows.some((window: { seconds: number }) => window.seconds >= 3)) {
                slate.push({
                    id: 'pact-linear', asset: 'duel/pact', after: parent.id, impact: 20,
                    hypothesis: 'Replace the quiet choice interval with the tie rule. Preserve the pact, simultaneous ballots and price of victory.',
                });
            }
        }
        if (['match/orbit-reveal','match/orbit-theatre-short'].includes(parent.asset)
            && existsSync(probe) && existsSync(report)) {
            const measured = JSON.parse(readFileSync(probe, 'utf8'));
            const source = JSON.parse(readFileSync(report, 'utf8'));
            if (measured.critic === 'portrait-pauses-v1' && measured.needsTrial === true &&
                measured.hash === source.sha256 && source.asset === parent.asset) {
                slate.push({
                    id: parent.id + '-sync', asset: parent.asset + '-sync', after: parent.id, impact: 14,
                    hypothesis: 'Change only mouth height to follow speech. Require identical audio and cues, fewer open mouths during quiet frames and no loss of loud speech movement.',
                });
            }
        }
        if (!existsSync(report)) continue;
        try {
            const production = JSON.parse(readFileSync(report, 'utf8'));
            if (production.asset !== parent.asset) continue;
            const { review, visualReview } = screeningEvidence(directory, production);
            if (review || visualReview) slate.push(...reviewTrials(parent, {
                productionPath: 'exports/studio/' + parent.asset + '.mp4',
                recommendations: [...(review?.recommendations ?? []), ...(visualReview?.recommendations ?? [])],
                weaknesses: [...(review?.weaknesses ?? []), ...(visualReview?.weaknesses ?? [])],
            }));
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
        }
    }
    const completed = new Map<string, Evidence>();
    const failed = new Set<string>();
    for (const trial of slate) {
        if (!/^[a-z0-9-]+$/.test(trial.id)) throw new Error('Invalid trial identifier');
        // Registered producer previews can be parents without being worker jobs.
        if (trial.after && !completed.has(trial.after)) {
            if (!/^[a-z0-9-]+$/.test(trial.after)) throw new Error('Invalid parent identifier');
            const parent = join(root, 'cycles', trial.after, 'report.json');
            if (existsSync(parent)) {
                const record = JSON.parse(readFileSync(parent, 'utf8'));
                if (record.id === trial.after && /^[a-f0-9]{64}$/.test(record.sha256)) {
                    completed.set(trial.after, { ...record, flags: record.flags ?? [] });
                }
            }
        }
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
