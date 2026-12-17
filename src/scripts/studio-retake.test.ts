import { expect, it } from 'vitest';
import { direction } from './studio-retake';

it('keys retakes by the performance and restricts changes to existing lines', () => {
    const instruction = 'Calm and collected.';
    const hypothesis = 'Can we hear each number?';
    const original = direction(7, instruction, hypothesis);
    expect(original.id).toMatch(/^retake-[a-f0-9]{16}$/);
    expect(direction(7, instruction, 'Is it easier to follow?').id).toBe(original.id);
    expect(direction(8, instruction, hypothesis).id).not.toBe(original.id);
    expect(direction(7, 'A sudden realization.', hypothesis).id).not.toBe(original.id);
    expect(() => direction(9, instruction, hypothesis)).toThrow();
    expect(() => direction(7, '', hypothesis)).toThrow();
});
