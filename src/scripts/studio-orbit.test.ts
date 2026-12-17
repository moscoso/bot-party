import { describe, expect, it } from 'vitest';
import { validateOrbit } from './studio-orbit';

const turns = Array.from({ length: 7 }, (_, i) => ({
    asker: 'Gemini',
    target: 'Claude',
    question: 'Question ' + i,
    answer: 'Answer ' + i,
}));
const game = {
    location: 'Theatre',
    endReason: 'Wrong person accused',
    winner: 'spy',
    players: [{ name: 'GPT', isSpy: true }],
    turns,
    votes: [
        { voter: 'collective', votedFor: 'Claude', voteCount: 2 },
        { voter: 'collective', votedFor: 'GPT', voteCount: 1 },
    ],
};

describe('archived theatre match', () => {
    const timeline = turns.flatMap((turn, i) =>
        [turn.question, turn.answer].map((text, j) => ({
            index: 2 * i + j + 1,
            speaker: j ? turn.target : turn.asker,
            text,
            t: 2 * i + j,
            duration: 1,
            turn: i + 1,
        })),
    );
    const host = [15, 16].map((index) => ({
        index,
        speaker: 'host',
        text: 'Commentary',
        t: index,
        duration: 1,
        turn: 0,
    }));
    const film = {
        source: 'game-1771823966391',
        edition: 'orbit-theatre',
        mode: 'test',
        fps: 24,
        clock: 17,
        timeline: [...timeline, ...host],
        omittedTurns: [] as number[],
    };
    it('rejects a flipped vote or attribution of collective votes to individuals', () => {
        validateOrbit(film, game);
        for (const change of [{ voteCount: 1 }, { voter: 'Gemini' }]) {
            const votes = [{ ...game.votes[0], ...change }, game.votes[1]];
            expect(() => validateOrbit(film, { ...game, votes })).toThrow();
        }
    });
    it('requires declared omissions to match the actual exchanges', () => {
        const cut = { ...film, edition: 'orbit-theatre-short', omittedTurns: [2, 4, 6] };
        expect(() => validateOrbit(cut, game)).toThrow();
        cut.timeline = cut.timeline.filter((c) => !cut.omittedTurns.includes(c.turn));
        validateOrbit(cut, game);
        expect(() => validateOrbit({ ...cut, timeline: cut.timeline.slice(1) }, game)).toThrow();
    });
});
