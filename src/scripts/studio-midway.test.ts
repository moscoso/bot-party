import { it, expect } from 'vitest';
import { midwayScript } from './studio-midway';

function archive() {
    const players = ['Claude', 'GPT', 'Gemini'].map((name) => ({
        id: name,
        name,
        provider: 'fixture',
        isSpy: name === 'GPT',
        role: 'PRIVATE',
    }));
    const turns = players.map((player, index) => {
        const target = players[(index + 1) % players.length];
        return {
            asker: player.name,
            askerId: player.id,
            target: target.name,
            targetId: target.id,
            question: 'What happened?',
            answer: 'Nothing.',
            notes: 'PRIVATE',
        };
    });
    return {
        gameId: 'game-789',
        players,
        turns,
        winner: 'civilians',
        location: 'Cafe',
        endReason: 'Spy guessed wrong!',
    };
}

it('keeps all public exchanges in order and excludes private fields', () => {
    const game = archive();
    const script = midwayScript(game.gameId, game);
    expect(script?.lines.slice(1, 7).map((row) => row.slice(0, 2))).toEqual(
        game.turns.flatMap((turn) => [
            [turn.asker, turn.question],
            [turn.target, turn.answer],
        ]),
    );
    expect(JSON.stringify(script)).not.toContain('PRIVATE');
    expect(script?.spy).toBe('GPT');
});

it('rejects uncertain attribution, incompatible results and multiple spies', () => {
    const game = archive();
    expect(midwayScript(game.gameId, { ...game, winner: 'spy' })).toBeUndefined();
    game.players[0].isSpy = true;
    expect(midwayScript(game.gameId, game)).toBeUndefined();
    game.players[0].isSpy = false;
    game.turns[0].question = 'Hey Gemini, what happened?';
    expect(midwayScript(game.gameId, game)).toBeUndefined();
});
