import { strict as assert } from 'node:assert';
import type { recurringTargets } from './studio-targets.ts';
import type { delayedHits } from './studio-delayed.ts';

interface Ranking {
    ranked: ReturnType<typeof recurringTargets>;
    delayed?: ReturnType<typeof delayedHits>;
}

export function selectLocalStory(ranking: Ranking) {
    const retry = ranking.ranked.find(row => row.references.length >= 3);
    return ranking.delayed?.[0] ?? (retry && {...retry, hit:-1});
}

// A word alone does not identify a performance. A second team may also
// have a story, and a different replay may use the same word.
export function verifyLocalStory(expected: NonNullable<ReturnType<typeof selectLocalStory>>,
    film: {story:unknown; source:string; scenes:{seq:number}[]}, source:string) {
    assert.equal(film.source,source);
    assert.deepEqual(film.story,expected);
    const seqs = film.scenes.map(scene => scene.seq);
    assert.equal(seqs[0],expected.references[0]);
    assert(expected.references.every(seq => seqs.includes(seq)));
    if (expected.hit > 0) assert(seqs.includes(expected.hit));
}
