/** Seeded random number generator so a game's setup (roles, order, picks) can be replayed exactly. */
export interface Rng {
    readonly seed: number;
    /** Float in [0, 1) */
    next(): number;
    /** Integer in [0, maxExclusive) */
    int(maxExclusive: number): number;
    pick<T>(items: readonly T[]): T;
    shuffle<T>(items: readonly T[]): T[];
    chance(probability: number): boolean;
}

export function randomSeed(): number {
    return Math.floor(Math.random() * 2 ** 31);
}

/** mulberry32: small, fast, good enough for games */
export function createRng(seed: number = randomSeed()): Rng {
    let state = seed >>> 0;
    const next = () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (maxExclusive: number) => Math.floor(next() * maxExclusive);
    return {
        seed,
        next,
        int,
        pick<T>(items: readonly T[]): T {
            if (items.length === 0) throw new Error("Cannot pick from an empty list");
            return items[int(items.length)];
        },
        shuffle<T>(items: readonly T[]): T[] {
            const copy = [...items];
            for (let i = copy.length - 1; i > 0; i--) {
                const j = int(i + 1);
                [copy[i], copy[j]] = [copy[j], copy[i]];
            }
            return copy;
        },
        chance(probability: number): boolean {
            return next() < probability;
        },
    };
}
