import { it, expect } from 'vitest';
import { editionShots, matchPerformances } from './studio-performance';

const take = { seq: 71, id: 'recording', start: 8, duration: 7 };
const performance = { source: 'game', timeline: [take], shots: { events: [71], rate: 24 } };
const cue = { seq: 71, id: 'recording', t: 3, offset: 2, duration: 4, speaker: 'GPT-2', kind: 'check' };
const edit = { source: 'game', timeline: [cue], commentary: [{ t: 7.5 }] };

it('carries the audio trim into the matched camera shot and preserves space for evidence', () => {
    expect(matchPerformances(edit, performance, true)[0]).toMatchObject({
        sourceStart: 10,
        sourceEnd: 14.5,
        start: 3,
        until: 7.5,
    });
    expect(editionShots('study-evidence', edit, performance)[0]).toMatchObject({
        sourceStart: 10,
        sourceEnd: 11.42,
        until: 4.42,
    });
    expect(editionShots('study-reaction', edit, performance)).toEqual([]);
});

it('rejects a different replay, wrong take, unverified event, ambiguous match and overlong trim', () => {
    for (const invalid of [
        { source: 'other' },
        { timeline: [{ ...take, id: 'other' }] },
        { shots: { events: [], rate: 24 } },
        { timeline: [take, take] },
        { timeline: [{ ...take, duration: 5 }] },
    ])
        expect(() => matchPerformances(edit, { ...performance, ...invalid }, true)).toThrow();
});
