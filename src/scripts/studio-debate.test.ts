import { expect, it } from 'vitest';
import { debateFrame } from './studio-debate';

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
