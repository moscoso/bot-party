import { describe, expect, it } from 'vitest';
import { nearestSeat } from './studio-seat-check.ts';

describe('seat transition check', () => {
    it('tolerates small compression changes on either reference', () => {
        expect(nearestSeat([8, 249], [5, 250], [230, 14])).toBe(1);
        expect(nearestSeat([226, 12], [5, 250], [230, 14])).toBe(2);
    });

    it('abstains when transitions or unrelated samples obscure the match', () => {
        expect(nearestSeat([51], [0], [100])).toBe(0);
        expect(nearestSeat([0], [0], [0])).toBe(0);
        expect(nearestSeat([500], [0], [100])).toBe(0);
    });
});
