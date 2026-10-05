import type { PlayerId } from "../../engine";
import type { Rng } from "../../engine";
import { ROLES, RoleId, Team, roleName } from "./roles";

/** A physical card. The Doppelgänger card remembers what it copied, wherever it ends up. */
export interface Card {
    id: number;
    role: RoleId;
    copied?: RoleId;
}

export interface Table {
    seats: Map<PlayerId, Card>;
    center: [Card, Card, Card];
}

/** The role a card counts as: a Doppelgänger card is whatever it copied */
export function effectiveRole(card: Card): RoleId {
    return card.role === "doppelganger" ? (card.copied ?? "doppelganger") : card.role;
}

/** A Doppelgänger that never copied anything (e.g. it was in the center) counts as a villager */
export function teamOf(role: RoleId): Team {
    return role === "doppelganger" ? "village" : ROLES[role].team;
}

export function cardLabel(card: Card): string {
    const role = effectiveRole(card);
    return card.role === "doppelganger" && card.copied ? `Doppel-${roleName(role)}` : roleName(role);
}

/** Shuffle the deck, give each player a card and put the last three in the center */
export function deal(deck: RoleId[], players: PlayerId[], rng: Rng): Table {
    if (deck.length !== players.length + 3) throw new Error(`Deck needs ${players.length + 3} cards for ${players.length} players (has ${deck.length})`);
    const cards = rng.shuffle(deck).map((role, id) => ({ id, role }));
    return {
        seats: new Map(players.map((p, i) => [p, cards[i]])),
        center: [cards[players.length], cards[players.length + 1], cards[players.length + 2]],
    };
}

export function swapPlayers(table: Table, a: PlayerId, b: PlayerId): void {
    const cardA = table.seats.get(a)!, cardB = table.seats.get(b)!;
    table.seats.set(a, cardB);
    table.seats.set(b, cardA);
}

export function swapWithCenter(table: Table, player: PlayerId, slot: number): void {
    const card = table.seats.get(player)!;
    table.seats.set(player, table.center[slot]);
    table.center[slot] = card;
}

export interface VoteResult {
    counts: Record<PlayerId, number>;
    /** Everyone who dies, in order (vote deaths, then Hunter shots) */
    dead: PlayerId[];
    hunterShots: Array<{ hunter: PlayerId; target: PlayerId }>;
}

/**
 * Official rules: the player(s) with the most votes die - but only if someone got more than one vote.
 * A Hunter who dies takes the player they voted for down too (and a dying Hunter target fires as well).
 */
export function resolveVotes(votes: Map<PlayerId, PlayerId>, finalRoles: Map<PlayerId, RoleId>): VoteResult {
    const counts: Record<PlayerId, number> = {};
    for (const target of votes.values()) counts[target] = (counts[target] ?? 0) + 1;
    const max = Math.max(0, ...Object.values(counts));

    const dead: PlayerId[] = max > 1 ? Object.keys(counts).filter(id => counts[id] === max) : [];
    const hunterShots: VoteResult["hunterShots"] = [];
    for (let i = 0; i < dead.length; i++) {
        const victim = dead[i];
        const target = votes.get(victim);
        if (finalRoles.get(victim) === "hunter" && target && !dead.includes(target)) {
            dead.push(target);
            hunterShots.push({ hunter: victim, target });
        }
    }
    return { counts, dead, hunterShots };
}

export interface WinResult {
    winningTeams: Team[];
    winners: PlayerId[];
    reason: string;
}

/**
 * Who wins, from the cards in front of players at the end of the night and who died.
 * - Village: a Werewolf died; or there were no Werewolves among the players and nobody died.
 * - Werewolf team: at least one player is a Werewolf and none died - unless a Tanner died.
 *   With no Werewolves among the players, the Minion wins if anyone other than a Minion died.
 * - Tanner: wins only if they die (and their death blocks a werewolf win).
 */
export function determineWinners(players: PlayerId[], finalRoles: Map<PlayerId, RoleId>, dead: Set<PlayerId>): WinResult {
    const role = (p: PlayerId) => finalRoles.get(p)!;
    const wolves = players.filter(p => role(p) === "werewolf");
    const minions = players.filter(p => role(p) === "minion");
    const deadTanners = players.filter(p => role(p) === "tanner" && dead.has(p));
    const wolfDied = wolves.some(p => dead.has(p));
    const tannerDied = deadTanners.length > 0;

    const teams = new Set<Team>();
    const reasons: string[] = [];
    if (tannerDied) {
        teams.add("tanner");
        reasons.push("the Tanner finally got their wish");
    }
    if (wolves.length > 0) {
        if (wolfDied) {
            teams.add("village");
            reasons.push("a werewolf was killed");
        } else if (!tannerDied) {
            teams.add("werewolf");
            reasons.push("no werewolf died");
        } else {
            reasons.push("no werewolf died, but the Tanner's death spoiled the werewolves' win");
        }
    } else if (dead.size === 0) {
        teams.add("village");
        reasons.push("there were no werewolves among the players and nobody died");
    } else {
        reasons.push("there were no werewolves among the players, but someone died");
        if (minions.length > 0 && [...dead].some(p => role(p) !== "minion") && !tannerDied) {
            teams.add("werewolf");
            reasons.push("the Minion got someone else killed");
        }
    }
    if (teams.size === 0) reasons.push("nobody wins");

    const winners = players.filter(p => {
        const team = teamOf(role(p));
        if (team === "tanner") return teams.has("tanner") && dead.has(p);
        return teams.has(team);
    });
    const reason = reasons.join("; ");
    return { winningTeams: [...teams], winners, reason: reason.charAt(0).toUpperCase() + reason.slice(1) };
}
