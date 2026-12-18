import { expect, test } from 'vitest';
import { claims, directCourt } from './studio-night-court.ts';

test('a mention of an opponent being Seer is not a self-claim', () => {
    const sides = ['A', 'B'].map((name) => ({ name, model: 'demo', role: 'Villager', reveal: 10, votes: [] }));
    const timeline = ["I'm the Seer.", 'A claims Seer.'].map((text, i) => ({
        seq: i,
        speaker: sides[i].name,
        t: i * 2,
        duration: 2,
        offset: 0,
        text,
        words: text.split(' ').map((text, n) => ({ text, startMs: n * 400, endMs: n * 400 + 250 })),
    }));
    const film = {
        source: 'example',
        sides,
        timeline,
        clock: 12,
        ballotAt: 4,
        result: { outcome: 'B dies', teams: ['village'] },
        selection: { tally: 8 },
    };
    expect(claims(film)).toEqual([0.93, null]);
    const edit = {
        ...film,
        cast: sides.map((s) => ({ ...s, front: '2 VOTES', at: 4, dealt: null })),
        fps: 10,
        mode: 'sample',
        baseline: 'example',
        baselineHash: 'example',
    };
    const pcm = Buffer.alloc(0);
    const pose = (i: number) => directCourt(edit, i, pcm).actors[0];
    expect(pose(39).board).toBe(0);
    expect(pose(50).board).toBe(1);
    expect(pose(66).flip).toBe(0);
    expect(pose(74).flip).toBe(1);
});
