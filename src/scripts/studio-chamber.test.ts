import { expect, it } from 'vitest';
import { chamberPose } from './studio-chamber';

const lead = {
    source: 'fixture',
    vote: 1,
    round: 6,
    ja: ['A', 'B'],
    nein: ['C', 'D'],
    action: 2,
    president: 'B',
    target: 'A',
    finalRound: 8,
    wasHitler: true,
    winners: ['B', 'C', 'D'],
    end: 3,
};

const lamps = (time: number) =>
    ['A', 'B', 'C', 'D'].map((id, index) => chamberPose(lead, id, index, time).lamp);

it('reveals the split on one frame and leaves the earlier scene neutral', () => {
    expect(lamps(0)).toEqual(['off', 'off', 'off', 'off']);
    expect(lamps(18 - 1 / 12)).toEqual(lamps(0));
    expect(lamps(18)).toEqual(['yes', 'yes', 'no', 'no']);
});

it('changes allegiance lights only after the public result and keeps the losing seat down', () => {
    expect(lamps(36.4)).toEqual(lamps(0));
    expect(lamps(36.5)).toEqual(['off', 'winner', 'winner', 'winner']);
    expect(chamberPose(lead, 'A', 0, 38).lift).toBe(0);
    expect(chamberPose(lead, 'B', 1, 38).lift).toBeGreaterThan(0.8);
});
