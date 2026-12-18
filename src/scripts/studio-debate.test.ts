import { expect, it } from 'vitest';
import { accusationFrame, ballotFrame, debateFrame } from './studio-debate';

it('names the target with a gesture before the silent reaction', () => {
    const accusation = accusationFrame(32 / 15, 0.7);
    expect(accusation.claude.point).toBeGreaterThan(0.9);
    expect(accusation.claude.point).toBeLessThan(1);
    expect(accusation.blue.shock).toBe(0);
    expect(accusationFrame(33 / 15, 0.7).blue.shock).toBeGreaterThan(0);
    expect(accusationFrame(34 / 15, 0.7).claude.point).toBe(1);
    expect(accusationFrame(2.45, 0.7).blue.shock).toBe(1);
    expect(accusationFrame(2.45, 0.7).blue.voice).toBe(0);
    expect(accusationFrame(4.2, 0).claude.point).toBe(0);
});

it('holds the reveal until the spoken payoff and staggers contact without mouthing the host line', () => {
    const glance = ballotFrame(30);
    expect(glance.blue.turn).toBe(1);
    expect(glance.red.turn).toBe(0);
    for (let i = 0; i < 81; i++) {
        const time = 28.6 + i / 15;
        const frame = ballotFrame(time);
        expect(frame.blue.voice + frame.red.voice).toBe(0);
        if (time < 32.6) expect(frame.unmask).toBe(0);
    }
    const offer = ballotFrame(32.95);
    expect(offer.blue.reach).toBeGreaterThan(offer.red.reach);
    const contact = ballotFrame(33.25);
    expect(contact.unmask).toBe(1);
    expect(contact.blue.reach).toBe(1);
    expect(contact.red.reach).toBe(1);
});

it('leads with the listener before handing the voice to the second seat', () => {
    const refusal = debateFrame(18.25, 0.8);
    expect(refusal.blue.emphasis).toBe(1);
    expect(refusal.blue.voice).toBe(0.8);
    expect(refusal.red.voice).toBe(0);
    const reaction = debateFrame(21.68, 0);
    expect(reaction.red.turn).toBeGreaterThan(0.8);
    expect(reaction.blue.look).toBeGreaterThan(0.9);
    expect(reaction.red.voice).toBe(0);
    expect(reaction.blue.voice).toBe(0);
    const echo = debateFrame(23.7, 0.6);
    expect(echo.blue.voice).toBe(0);
    expect(echo.red.voice).toBe(0.6);
    expect(echo.red.lift).toBeGreaterThan(0.75);
});
