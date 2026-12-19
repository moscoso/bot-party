// Staged reactions to public information. No player speech or decisions change.
interface Pose {
    yaw: number;
    look: number;
    lean: number;
    slump: number;
    pride: number;
    shock: number;
    lift: number;
    nod: number;
    blink: number;
}

export function ballotActing<T extends Pose>(poses: T[], time: number, quote: number, reveal: number) {
    const [seer, wolf, witness, partner] = poses.map(pose => ({ ...pose }));
    const move = (start: number, duration = .55) => {
        const u = Math.max(0, Math.min(1, (time - start) / duration));
        return u * u * (3 - 2 * u);
    };
    const hold = (start: number, end: number) => move(start) - move(end);
    const beat = (at: number, width = .3) => Math.exp(-(((time - at) / width) ** 2));

    // The abandoned partner objects first. Eye movement precedes the turn.
    const appeal = hold(.55, 3.4);
    partner.yaw = -.42 - .27 * appeal;
    partner.look = -1;
    partner.shock = .85 * beat(1.65, .52);
    partner.lean = .82 * appeal;
    partner.lift = .49 * hold(1.55, 3.1);
    partner.slump = .62 * hold(2.35, reveal);
    partner.nod = .1 * beat(3.45);
    partner.pride = .12 + .72 * hold(reveal + .65, reveal + 3.25);

    const glance = hold(1.05, 3.9);
    const explanation = hold(quote, quote + 3.3);
    witness.look = -1 + 2 * hold(.79, 3.67);
    witness.yaw = -.38 + 1.01 * glance;
    witness.blink = Math.max(witness.blink, beat(4.1, .13));
    witness.lean = -.55 * glance + .73 * explanation;
    witness.lift = .32 * explanation + .17 * beat(quote + 1.58);
    witness.nod = .2 * beat(quote + 1.58) - .09 * beat(quote + 2.1);
    witness.shock = .65 * beat(1.98, .44);
    witness.slump = .36 * hold(2, quote) + .82 * move(reveal + 3.6, .95);
    witness.pride = .1 + .76 * hold(reveal + .38, reveal + 3.35);

    // The earlier vote already eliminated both rivals. Keep that consequence
    // through the ballot reading. Then contrast the team win with the cost.
    wolf.slump = .68 + .32 * move(reveal);
    wolf.yaw = .37 - .93 * move(reveal + .38);
    wolf.look = 1 - 2 * move(reveal + .12);
    wolf.nod = .13 * move(reveal + 1.1);
    wolf.shock = .83 * beat(reveal + .35);
    seer.pride = .18 + .76 * hold(reveal + .3, reveal + 3.35);
    seer.lift = .63 * hold(reveal + 1.2, reveal + 3.34);
    seer.slump = .87 * move(reveal + 3.65, .87);
    seer.nod = .19 * move(reveal + 4.27);
    seer.shock = .6 * beat(reveal + 3.72);
    return [seer, wolf, witness, partner];
}
