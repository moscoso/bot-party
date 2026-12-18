import { describe, expect, it } from 'vitest';
import { comedyTrials, eligibleTrials, reviewTrials, type Trial } from './studio-queue';
import { publicBallots } from './studio-casebook';

it('only uses a pot preview recommendation for the reviewed match', () => {
    const parent = { id: 'five-unused', asset: 'match/five-unused', impact: 1, hypothesis: 'ending' };
    const review = {
        productionPath: 'exports/studio/match/five-unused.mp4',
        recommendations: ['Preview the accumulating pot'],
    };
    expect(reviewTrials(parent, review)[0].asset).toBe('match/five-preview');
    expect(reviewTrials(parent, { ...review, productionPath: 'other' })).toEqual([]);
    expect(reviewTrials(parent, { ...review, recommendations: [] })).toEqual([]);
});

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
    it('turns a ballot-split screening into a single follow-up tied to the correct baseline', () => {
        const parent = { ...opening, id: 'voting-blocs', asset: 'casebook/sides' };
        const trial = reviewTrials(parent, {
            productionPath: 'exports/studio/casebook/sides.mp4',
            recommendations: ['Lead with the ballot split.'],
        });
        expect(trial.map((item) => item.asset)).toEqual(['casebook/swing']);
        const complete = new Map([
            [parent.id, { flags: [] }],
            [trial[0].id, { flags: [] }],
        ]);
        expect(eligibleTrials(trial, complete, new Set(), [])).toEqual([]);
    });
    it('binds each suggestion to the reviewed asset and its completed trial', () => {
        const parent = { ...opening, asset: 'casebook/tight' };
        const evidence = {
            productionPath: 'exports/studio/casebook/tight.mp4',
            recommendations: ['Try a distinct verdict'],
            weaknesses: ['Missing a character turn'],
        };
        const trials = reviewTrials(parent, evidence);
        expect(trials.map((trial) => trial.asset)).toEqual(['casebook/floor', 'casebook/taunt']);
        expect(trials.every((trial) => trial.after === parent.id)).toBe(true);
        expect(reviewTrials(opening, evidence)).toEqual([]);
        expect(reviewTrials(parent, { ...evidence, recommendations: {}, weaknesses: null })).toEqual([]);
    });

    it('uses only public final votes and subsequent public reveals', () => {
        const vote = {
            seq: 1,
            type: 'vote.cast',
            visibility: { scope: 'public' },
            data: { ballot: 'final', voterId: 'A', choice: 'B' },
        };
        const reveal = {
            seq: 2,
            type: 'player.revealed',
            visibility: { scope: 'public' },
            data: { playerId: 'A', role: 'Villager' },
        };
        expect(publicBallots([vote, reveal])).toEqual([
            { voter: 'A', target: 'B', role: 'Villager', voteSeq: 1, revealSeq: 2 },
        ]);
        expect(() => publicBallots([vote, { ...reveal, visibility: { scope: 'private' } }])).toThrow();
        expect(() => publicBallots([vote, { ...reveal, seq: 0 }])).toThrow();
        expect(publicBallots([{ ...vote, visibility: { scope: 'private' } }, reveal])).toEqual([]);
    });
    it('selects fixed experiments from review evidence and ignores unrelated recommendations', () => {
        const productionPath = 'exports/studio/support/vote.mp4';
        const recommendations = ['End immediately and add a vote-stamp payoff.', '../unexpected'];
        const trials = comedyTrials({ productionPath, recommendations });
        expect(trials.map((trial) => trial.asset)).toEqual(['support/snap', 'support/counted']);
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
it('queues the two bounded claim edits only for the matching review and completed sources', () => {
    const parent = {id:'seer-216836d8-ballot',asset:'archive/seer-216836d8-ballot',impact:1,hypothesis:'ballot'};
    const review = {productionPath:'exports/studio/'+parent.asset+'.mp4', recommendations:['Show the unique Seer in the center and over the claimant.']};
    const trials = reviewTrials(parent,review);
    expect(trials.map(t=>t.id)).toEqual(['seer-216836d8-double','seer-216836d8-outline']);
    expect(reviewTrials(parent,{...review,productionPath:'other'})).toEqual([]);
    expect(reviewTrials(parent,{...review,recommendations:['Different lighting']})).toEqual([]);
    const completed=new Map<string,{flags:string[]}>();
    const pending=()=>eligibleTrials(trials,completed,new Set(),[]).map(t=>t.id);
    expect(pending()).toEqual([]);
    completed.set('seer-216836d8-seats',{flags:[]});
    expect(pending()).toEqual([trials[0].id]);
    completed.set(trials[0].id,{flags:[]});
    expect(pending()).toEqual([trials[1].id]);
    completed.set(trials[1].id,{flags:[]});
    expect(pending()).toEqual([]);
});

it('uses a fixed recall experiment only for matching review evidence', () => {
    const parent = { id: 'discard-gentle', asset: 'match/discard-gentle', impact: 1, hypothesis: 'decision' };
    const productionPath = 'exports/studio/match/discard-gentle.mp4';
    const recommendations = ['Name the president and recall the earlier claim.'];
    expect(reviewTrials(parent, {productionPath, recommendations})[0]?.id).toBe('discard-recall');
    expect(reviewTrials(parent, {productionPath, recommendations: ['Name the president']})).toEqual([]);
    expect(reviewTrials(parent, {productionPath: 'wrong.mp4', recommendations})).toEqual([]);
});
