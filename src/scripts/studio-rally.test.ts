import { expect, it } from 'vitest';
import { recurringTargets } from './studio-targets.ts';

it('ranks retries across distinct turns without mixing sides or counting duplicate targets', () => {
    const first = { seq: 10, team: 'blue' as const, clue: 'A', intended: ['X', 'Y', 'X'] };
    const rows = recurringTargets([
        first,
        first,
        { ...first, seq: 11, team: 'red', clue: 'B' },
        { ...first, seq: 12, clue: 'C', intended: ['Y'] },
        { ...first, seq: 13, clue: 'D', intended: ['Y', 'X'] },
    ]);
    expect(rows).toEqual([
        { word: 'Y', team: 'blue', clues: ['A', 'C', 'D'], references: [10, 12, 13] },
        { word: 'X', team: 'blue', clues: ['A', 'D'], references: [10, 13] },
    ]);
});
it('abstains when a target occurs only once per side', () => {
    expect(
        recurringTargets([
            { seq: 1, team: 'red', clue: 'A', intended: ['X'] },
            { seq: 2, team: 'blue', clue: 'B', intended: ['X'] },
        ]),
    ).toEqual([]);
});

import { publicRetries } from './studio-retries.ts';

it('distinguishes missing evidence from a completed game with no public retries', () => {
    const turn = {type:'codenames.turn',visibility:{scope:'public'},seq:1,
        data:{team:'blue' as const, clue:'A', intended:['X']}};
    const hidden = {...turn, seq:2, visibility:{scope:'private'}};
    const result = {...turn,seq:3,type:'codenames.result'};
    expect(publicRetries([turn,hidden])).toBeNull();
    expect(publicRetries([turn,hidden,result])).toEqual([]);
    expect(publicRetries([turn,{...turn,seq:2},result])?.[0].references).toEqual([1,2]);
});
