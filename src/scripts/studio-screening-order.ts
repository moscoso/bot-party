import { randomInt } from 'node:crypto';

export interface ScreeningCandidate {
    ticket: string;
    seconds: number;
    source: string;
    finished: number;
    interrupted: boolean;
    featured?: boolean;
}

// Shuffle first so equal-time variants and the older pool have no filename bias.
// A backlog draw can lead any session. Otherwise take one recent film per source
// before returning to the same game. No creative scores affect order.
export function screeningOrder<T extends ScreeningCandidate>(films: T[], draw: (max: number) => number = randomInt) {
    const shuffled = films.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = draw(i + 1);
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const queue = shuffled.filter((f) => f.interrupted);
    const fresh = shuffled.filter((f) => !f.interrupted);
    queue.push(...fresh.filter(f => f.featured).sort((a,b) => b.finished-a.finished));
    const waiting = fresh.filter(f => !f.featured);
    const newest = waiting.slice().sort((a, b) => b.finished - a.finished);
    const seen = new Set<string>();
    const recent = new Set<T>();
    for (const film of newest) {
        if (seen.has(film.source)) continue;
        seen.add(film.source);
        recent.add(film);
    }
    const backlog = waiting.filter((f) => !recent.has(f));
    const firstOlder = draw(4);
    let position = 0;
    while (recent.size || backlog.length) {
        if (backlog.length && (!recent.size || position % 4 === firstOlder)) {
            queue.push(backlog.pop()!);
        } else {
            const film = recent.values().next().value!;
            recent.delete(film);
            queue.push(film);
        }
        position++;
    }
    return queue;
}
