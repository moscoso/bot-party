import { expect, it } from 'vitest';
import { beachScript } from './studio-beach';

it('preserves the public target discrepancy and rejects invented results', () => {
    const game = {
        players: ['GPT-1', 'GPT-2', 'Gemini', 'Claude'].map((name) => ({ name, isSpy: name === 'GPT-2' })),
        turns: [
            ['GPT-1', 'GPT-2'],
            ['GPT-2', 'Claude'],
            ['Claude', 'GPT-1'],
            ['GPT-1', 'Gemini'],
        ].map(([asker, target], index) => ({
            asker,
            target,
            question: index === 2 ? 'GPT-2, question?' : 'Question?',
            answer: 'Answer.',
        })),
        winner: 'spy',
        location: 'Beach',
        endReason: 'Spy was caught but correctly guessed the location!',
    };
    const { lines } = beachScript(game);
    expect(lines[5].slice(0, 2)).toEqual(['Claude', 'GPT-2, question?']);
    expect(lines[6][0]).toBe('GPT-1');
    expect(() => beachScript({ ...game, winner: 'village' })).toThrow();
    expect(() => beachScript({ ...game, endReason: 'Spy guessed wrong!' })).toThrow();
});
