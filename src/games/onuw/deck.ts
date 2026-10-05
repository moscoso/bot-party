import { ConfigError } from "../../engine";
import { RoleId, parseRole, roleName } from "./roles";

export type DeckPreset = "recommended" | "beginner" | "chaos" | "custom";

const CORE: RoleId[] = ["werewolf", "werewolf", "seer", "robber", "troublemaker"];

/** Recommended additions, in order, as the table grows (Masons come as a pair) */
const RECOMMENDED_EXTRAS: RoleId[] = ["villager", "insomniac", "drunk", "minion", "tanner", "hunter", "mason", "mason", "villager", "villager"];

/** Everything, Doppelgänger first */
const CHAOS: RoleId[] = ["werewolf", "werewolf", "doppelganger", "seer", "robber", "troublemaker", "drunk", "insomniac", "tanner", "minion", "hunter", "mason", "mason"];

/** Take roles in priority order until the deck has `size` cards, padding with Villagers */
function fill(base: RoleId[], extras: RoleId[], size: number): RoleId[] {
    const wanted = [...base, ...extras];
    const deck: RoleId[] = [];
    for (let i = 0; i < wanted.length && deck.length < size; i++) {
        // Masons only come as a pair: skip both if there's room for just one
        if (wanted[i] === "mason" && wanted[i + 1] === "mason") {
            if (size - deck.length >= 2) deck.push("mason", "mason");
            i++;
            continue;
        }
        deck.push(wanted[i]);
    }
    while (deck.length < size) deck.push("villager");
    return deck;
}

/** Build a deck of players + 3 cards */
export function buildDeck(preset: DeckPreset, players: number, custom = ""): RoleId[] {
    const size = players + 3;
    switch (preset) {
        case "recommended": return fill(CORE, RECOMMENDED_EXTRAS, size);
        case "beginner": return fill(CORE, [], size);
        case "chaos": return fill(CHAOS, [], size);
        case "custom": return parseCustomDeck(custom, players);
    }
}

export function parseCustomDeck(text: string, players: number): RoleId[] {
    const size = players + 3;
    const roles: RoleId[] = [];
    for (const raw of text.split(/[,\n]/).map(s => s.trim()).filter(Boolean)) {
        // Allow "2x werewolf", "werewolf x2", "werewolf ×2"
        let count = 1, name = raw, m;
        if ((m = raw.match(/^(\d+)\s*[x×]\s*(.+)$/i))) [count, name] = [Number(m[1]), m[2]];
        else if ((m = raw.match(/^(.+?)\s*[x×]\s*(\d+)$/i))) [count, name] = [Number(m[2]), m[1]];
        const role = parseRole(name);
        if (!role) throw new ConfigError(`Unknown role "${name}"`);
        for (let i = 0; i < count; i++) roles.push(role);
    }
    if (roles.length !== size) throw new ConfigError(`Custom deck has ${roles.length} cards; ${players} players need exactly ${size} (players + 3)`);
    if (!roles.includes("werewolf")) throw new ConfigError("Custom deck needs at least one Werewolf");
    for (const single of ["doppelganger", "minion", "seer", "robber", "troublemaker", "drunk", "insomniac", "hunter", "tanner"] as RoleId[]) {
        if (roles.filter(r => r === single).length > 1) throw new ConfigError(`Only one ${roleName(single)} card exists`);
    }
    if (roles.filter(r => r === "werewolf").length > 2) throw new ConfigError("The base game has only two Werewolf cards");
    if (roles.filter(r => r === "mason").length > 2) throw new ConfigError("The base game has only two Mason cards");
    return roles;
}

/** "Werewolf ×2, Seer, Robber, ..." */
export function describeDeck(deck: RoleId[]): string {
    const counts = new Map<RoleId, number>();
    for (const r of deck) counts.set(r, (counts.get(r) ?? 0) + 1);
    return [...counts].map(([r, n]) => n > 1 ? `${roleName(r)} ×${n}` : roleName(r)).join(", ");
}
