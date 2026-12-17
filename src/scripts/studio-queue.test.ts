import { describe, expect, it } from 'vitest';
import { comedyTrials, eligibleTrials, type Trial } from './studio-queue';

const opening: Trial = { id: 'first', asset: 'quiz/recap', hypothesis: 'find repeats', impact: 5 };
const sequel: Trial = {
    id: 'second',
    asset: 'quiz/predict',
    hypothesis: 'ask viewers',
    impact: 9,
    after: 'first',
    trigger: 'repeat',
};

describe('continuous creative queue', () => {
    it('selects fixed experiments from review evidence and ignores unrelated recommendations', () => {
        const productionPath = 'exports/studio/support/vote.mp4';
        const recommendations = ['End immediately and add a vote-stamp payoff.', '../unexpected'];
        const trials = comedyTrials({ productionPath, recommendations });
        expect(trials.map(trial => trial.asset)).toEqual(['support/snap', 'support/counted']);
        expect(comedyTrials({ productionPath: 'other', recommendations })).toEqual([]);
        expect(comedyTrials({ productionPath, recommendations: ['Use a new character'] })).toEqual([]);
        expect(eligibleTrials(trials, new Map(), new Set(), [])).toEqual([]);
    });
    it('unlocks a follow-up immediately after supporting evidence arrives', () => {
        const completed = new Map<string, { flags: string[] }>();
        const next = () => eligibleTrials([opening, sequel], completed, new Set(), []).map((t) => t.id);
        expect(next()).toEqual(['first']);
        completed.set('first', { flags: [] });
        expect(next()).toEqual([]);
        completed.set('first', { flags: ['repeat'] });
        expect(next()).toEqual(['second']);
        completed.set('second', { flags: [] });
        expect(next()).toEqual([]);
    });
    it('keeps failed trials locked and rejects unsafe or duplicate identifiers', () => {
        expect(eligibleTrials([opening, sequel], new Map(), new Set(['first']), [])).toEqual([]);
        for (const trial of [opening, { ...sequel, asset: '../private' }]) {
            expect(() => eligibleTrials([opening, trial], new Map(), new Set(), [])).toThrow();
        }
    });
});
