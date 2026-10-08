import type { PlayerId, Rng } from "../../engine";

export type Policy = "liberal" | "fascist";
export type Role = "liberal" | "fascist" | "hitler";
export type Team = "liberal" | "fascist";
export type Power = "investigate" | "special-election" | "peek" | "execute";

// Every name the players see lives here, so the game can be re-themed in one place
export const ROLE_NAME: Record<Role, string> = { liberal: "Liberal", fascist: "Fascist", hitler: "Hitler" };
export const ROLE_EMOJI: Record<Role, string> = { liberal: "🕊️", fascist: "🐍", hitler: "💀" };
export const TEAM_NAME: Record<Team, string> = { liberal: "The Liberals", fascist: "The Fascists" };
export const POLICY_NAME: Record<Policy, string> = { liberal: "Liberal", fascist: "Fascist" };
export const POLICY_EMOJI: Record<Policy, string> = { liberal: "🟦", fascist: "🟥" };
export const POWER_NAME: Record<Power, string> = {
    investigate: "Investigate Loyalty", "special-election": "Special Election", peek: "Policy Peek", execute: "Execution",
};
export const POWER_EMOJI: Record<Power, string> = { investigate: "🔍", "special-election": "🎟️", peek: "👀", execute: "🔫" };

export const LIBERAL_POLICIES = 6;
export const FASCIST_POLICIES = 11;
export const LIBERAL_WIN = 5;
export const FASCIST_WIN = 6;
/** From this many Fascist policies on, electing Hitler Chancellor wins the game for the Fascists */
export const HITLER_ZONE = 3;
/** From this many Fascist policies on, the Chancellor may propose a veto */
export const VETO_ZONE = 5;
/** Failed elections in a row that throw the country into chaos (the top policy is enacted) */
export const CHAOS = 3;

export function teamOf(role: Role): Team {
    return role === "liberal" ? "liberal" : "fascist";
}

const ROLE_COUNTS: Record<number, { liberals: number; fascists: number }> = {
    5: { liberals: 3, fascists: 1 }, 6: { liberals: 4, fascists: 1 }, 7: { liberals: 4, fascists: 2 },
    8: { liberals: 5, fascists: 2 }, 9: { liberals: 5, fascists: 3 }, 10: { liberals: 6, fascists: 3 },
};

/** Liberals and Fascists (besides Hitler) at each table size, as in the official rules */
export function roleCounts(players: number): { liberals: number; fascists: number } {
    const counts = ROLE_COUNTS[players];
    if (!counts) throw new Error(`Secret Hitler needs 5-10 players (got ${players})`);
    return counts;
}

export function dealRoles(ids: readonly PlayerId[], rng: Rng): Map<PlayerId, Role> {
    const { liberals, fascists } = roleCounts(ids.length);
    const roles = rng.shuffle<Role>([...Array(liberals).fill("liberal"), ...Array(fascists).fill("fascist"), "hitler"]);
    return new Map(ids.map((id, i) => [id, roles[i]]));
}

/** With 5-6 players Hitler knows who the Fascist is; at bigger tables only the Fascists know who Hitler is */
export function hitlerKnowsFascists(players: number): boolean {
    return players <= 6;
}

/** The President's power for each Fascist policy (index 0 is the 1st), by table size, as on the official boards */
export function fascistTrack(players: number): Array<Power | null> {
    if (players <= 6) return [null, null, "peek", "execute", "execute"];
    if (players <= 8) return [null, "investigate", "special-election", "execute", "execute"];
    return ["investigate", "investigate", "special-election", "execute", "execute"];
}

/** The power the nth Fascist policy (1-based) gives the President, if any */
export function powerFor(players: number, fascistPolicies: number): Power | null {
    return fascistTrack(players)[fascistPolicies - 1] ?? null;
}

/**
 * The policy deck (top first): 6 Liberal and 11 Fascist tiles. Discards go to a discard pile, which is shuffled
 * back in with the rest of the deck whenever fewer than 3 tiles are left.
 */
export class PolicyDeck {
    draw: Policy[];
    discards: Policy[] = [];

    constructor(private readonly rng: Rng) {
        this.draw = rng.shuffle<Policy>([...Array(LIBERAL_POLICIES).fill("liberal"), ...Array(FASCIST_POLICIES).fill("fascist")]);
    }

    get size(): number {
        return this.draw.length;
    }

    take(n: number): Policy[] {
        this.refill(n);
        return this.draw.splice(0, n);
    }

    peek(n: number): Policy[] {
        this.refill(n);
        return this.draw.slice(0, n);
    }

    discard(...policies: Policy[]): void {
        this.discards.push(...policies);
    }

    /** With fewer than `n` tiles left, shuffle them together with the discard pile into a new deck */
    refill(n = 3): void {
        if (this.draw.length >= n) return;
        this.draw = this.rng.shuffle([...this.draw, ...this.discards]);
        this.discards = [];
    }
}

/** Policies as a code, Fascist first: [Liberal, Fascist, Fascist] is "FFL" */
export function policyCode(policies: readonly Policy[]): string {
    const fascist = policies.filter(p => p === "fascist").length;
    return "F".repeat(fascist) + "L".repeat(policies.length - fascist);
}

/** The policies left after removing one of the given kind */
export function without(policies: readonly Policy[], policy: Policy): Policy[] {
    const rest = [...policies];
    const index = rest.indexOf(policy);
    if (index < 0) throw new Error(`No ${policy} policy to remove`);
    rest.splice(index, 1);
    return rest;
}

/** An election passes with more Ja! than Nein votes; a tie fails */
export function electionPasses(ja: number, nein: number): boolean {
    return ja > nein;
}

/**
 * Who the President may nominate: any other living player except the last elected President and Chancellor
 * (term limits). With 5 or fewer players alive, only the last elected Chancellor is term-limited.
 */
export function eligibleChancellors(president: PlayerId, alive: readonly PlayerId[], lastElected?: { president: PlayerId; chancellor: PlayerId }): PlayerId[] {
    const limited = new Set(lastElected ? (alive.length > 5 ? [lastElected.president, lastElected.chancellor] : [lastElected.chancellor]) : []);
    return alive.filter(id => id !== president && !limited.has(id));
}

export function policyWinner(liberal: number, fascist: number): Team | null {
    if (liberal >= LIBERAL_WIN) return "liberal";
    if (fascist >= FASCIST_WIN) return "fascist";
    return null;
}

/** What a President can claim: what they drew → what they passed on (F = Fascist, L = Liberal) */
export const PRESIDENT_CLAIMS = ["FFF→FF", "FFL→FF", "FFL→FL", "FLL→FL", "FLL→LL", "LLL→LL"];
/** What a Chancellor can claim they were handed */
export const CHANCELLOR_CLAIMS = ["FF", "FL", "LL"];

/** The President's "passed" and the Chancellor's "received" disagree: at least one of them is lying */
export function claimsConflict(presidentClaim: string, chancellorClaim: string): boolean {
    const passed = presidentClaim.split("→")[1];
    return !!passed && passed !== chancellorClaim;
}
