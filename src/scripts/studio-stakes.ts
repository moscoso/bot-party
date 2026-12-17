import type { Match } from './studio-five-show.ts';
import type { Trial } from './studio-queue.ts';

type PublicMatch = Pick<Match, 'history' | 'deck' | 'timeline' | 'source'>;

// Reviewers can suggest experiments, including when they disclose exposure. Never promote from a single vote.
export function stakesTrial(parent: Trial, film: PublicMatch, recommendationKey: string): Trial | undefined {
    const series = /^match\/five-series-([1-9]\d{0,2})-rivals$/.exec(parent.asset);
    if (!series || !/^[a-f0-9]{24}$/.test(recommendationKey) || film.history.length !== 5) return;
    if (film.timeline[0]?.duration < 4 || !film.timeline[0] || film.timeline[0].reveal) return;
    const previous = film.history.slice(0, -1);
    const scores = previous.at(-1)!.scores;
    const deficit = Math.abs(scores[0] - scores[1]);
    const pot = film.history.at(-1)!.pot;
    if (!(deficit > 0 && pot > deficit)) return;
    const trailing = scores[0] < scores[1] ? 0 : 1;
    const available = [0, 1].map((seat) =>
        film.deck.filter((card) => !previous.some((hand) => hand.moves[seat] === card)),
    );
    const comebackPossible = available[trailing].some((card) => available[1 - trailing].some((other) => card > other));
    if (!comebackPossible) return;
    return {
        id: parent.id + '-stakes',
        after: parent.id,
        asset: 'match/five-series-' + series[1] + '-stakes',
        impact: 42,
        hypothesis:
            'Transfer preview suggestion ' +
            recommendationKey +
            ' to ' +
            film.source +
            '. Show the ' +
            scores.join('–') +
            ' score and ' +
            pot +
            ' points at risk before dealing. Check whether viewers understand the reset. No result shown.',
    };
}
