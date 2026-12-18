import { it, expect } from 'vitest';
import { reversals } from './studio-reversals';

function example() {
    return {
        id: 'example',
        seats: ['A', 'B', 'C', 'D'].map((id, i) => ({ id, model: i < 2 ? 'one' : 'two' })),
        events: [
            {
                seq: 1,
                type: 'secret-hitler.government',
                visibility: { scope: 'public' },
                data: { ja: ['A', 'B'], nein: ['C', 'D'] },
            },
            {
                seq: 2,
                type: 'secret-hitler.execution',
                visibility: { scope: 'public' },
                data: { president: 'B', target: 'A' },
            },
            { seq: 3, type: 'game.ended', visibility: { scope: 'public' }, data: { winners: ['B', 'C', 'D'] } },
        ],
    };
}
it('requires three public events in order', () => {
    expect(reversals(example())).toHaveLength(1);
    for (const index of [0, 1, 2]) {
        const g = example();
        g.events[index].visibility.scope = 'private';
        expect(reversals(g)).toEqual([]);
    }
});
it('rejects missing voters, mixed models, and eliminations across blocs', () => {
    const g = example();
    g.events[0].data.ja = ['A'];
    expect(reversals(g)).toEqual([]);
    g.events[0].data.ja = ['A', 'B'];
    g.seats[1].model = 'two';
    expect(reversals(g)).toEqual([]);
    g.seats[1].model = 'one';
    g.events[1].data.target = 'C';
    expect(reversals(g)).toEqual([]);
});
