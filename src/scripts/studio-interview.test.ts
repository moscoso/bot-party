import { expect, test } from 'vitest';
import { ballotEvidence, challengerFrame, interviewFrame } from './studio-interview.js';

test('the ending requires public counts and the final role, never the dealt role', () => {
    const tally = {
        seq: 564,
        type: 'vote.tallied',
        visibility: { scope: 'public' },
        data: { counts: { 'Claude-1': 5, 'GPT-2': 3 }, outcome: 'Claude-1 dies' },
    };
    const role = {
        seq: 568,
        type: 'player.revealed',
        visibility: { scope: 'public' },
        data: { playerId: 'Claude-1', role: 'Villager' },
    };
    const game = { events: [tally, role] };
    expect(ballotEvidence(game)).toEqual([564, 568]);
    role.visibility.scope = 'private';
    expect(() => ballotEvidence(game)).toThrow();
    role.visibility.scope = 'public';
    role.data.role = 'Seer';
    expect(() => ballotEvidence(game)).toThrow();
    role.data.role = 'Villager';
    tally.data.counts['Claude-1'] = 4;
    expect(() => ballotEvidence(game)).toThrow();
});

test('the challengers speak in public event order and stay silent during commentary', () => {
    for (const [time, left, right] of [
        [8.34, 0, 0],
        [9, 1, 0],
        [11.8, 0, 0],
        [12, 0, 1],
        [13.3, 0, 0],
        [20.8, 0, 0],
    ]) {
        const frame = challengerFrame(time, 1);
        expect([frame.blue.voice, frame.red.voice]).toEqual([left, right]);
    }
    expect(challengerFrame(20, 0).red.shock).toBe(0);
    expect(challengerFrame(21, 0).red.shock).toBe(1);
});

test('the hand grips the microphone through the entire redirect', () => {
    for (let frame = 72; frame <= 78; frame++) {
        expect(interviewFrame(frame / 12, 0.7).red.grip).toBe(1);
    }
    expect(interviewFrame(6, 0).microphone).toBeGreaterThan(0);
    expect(interviewFrame(6.5, 0).microphone).toBeLessThan(0);
});

test('offscreen challengers leave both players silent and the ballot precedes the reveal', () => {
    expect(interviewFrame(4, 1).blue.voice).toBe(1);
    expect(interviewFrame(7, 1).red.voice).toBe(1);
    const reaction = interviewFrame(12, 1);
    expect([reaction.blue.voice, reaction.red.voice]).toEqual([0, 0]);
    expect(interviewFrame(20, 0).unmask).toBe(0);
    expect(interviewFrame(21, 0).unmask).toBe(1);
});
