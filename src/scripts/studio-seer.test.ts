import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { seerEdition } from './studio-seer.js';

const id = '216836d8-aa40-4e4d-91b7-93bf7cba6d62';
const source = 'data/games/' + id + '.json';
const load = () => JSON.parse(readFileSync(source, 'utf8'));

test('the ballot story requires public evidence before voice assembly', () => {
    const game = {
        id,
        seats: [{ model: 'gpt-6-luna' }, { model: 'claude-opus-5-5' }],
        events: [
            {
                seq: 564,
                type: 'vote.tallied',
                visibility: { scope: 'private' },
                data: { counts: { 'Claude-1': 5, 'GPT-2': 3 }, outcome: 'Claude-1 dies' },
            },
        ],
    };
    expect(() => seerEdition(game, 'seer-216836d8-open')).toThrow(/visibility/);
});

test.skipIf(!existsSync(source) || !existsSync('data/voice/721933eebcecaccf766cb3f9.json'))(
    'local matched editions keep the same cast, dialogue and timing',
    () => {
        const game = load();
        const late = seerEdition(game, 'seer-216836d8-cast');
        const early = seerEdition(game, 'seer-216836d8-open');
        expect({ ...late, suspense: false }).toEqual(early);
        expect(late.suspense).toBe(true);
        expect(early.timeline.map((c) => c.seq)).toEqual([155, 196, 209, 486, 504, 561]);
        expect(early.cast).toMatchObject({ 'Claude-1': 'aiden', 'GPT-2': 'vivian' });
        const ballot = game.events.find((e: { seq: number }) => e.seq === 561);
        ballot.data.reason = 'different explanation';
        expect(() => seerEdition(game, 'seer-216836d8-open')).toThrow();
    },
);
