export function cardPaths() {
    // Index by physical card, not the player currently holding it.
    const original = [0, 1, 2, 3];
    const exchange = (seats: number[], a: number, b: number) => seats.map((x) => (x === a ? b : x === b ? a : x));
    const first = exchange(original, 0, 1);
    const claimed = exchange(first, 1, 2);
    return { original, first, claimed };
}
