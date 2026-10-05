/** One Night Ultimate Werewolf (Bezier Games) base-game roles */
export type RoleId =
    | "doppelganger" | "werewolf" | "minion" | "mason" | "seer" | "robber"
    | "troublemaker" | "drunk" | "insomniac" | "villager" | "hunter" | "tanner";

export type Team = "village" | "werewolf" | "tanner";

export interface RoleInfo {
    id: RoleId;
    name: string;
    emoji: string;
    team: Team;
    /** What the card does, as printed */
    ability: string;
    /** Strategy notes for AI players holding this card at the start */
    tips: string;
}

export const ROLES: Record<RoleId, RoleInfo> = {
    doppelganger: {
        id: "doppelganger", name: "Doppelgänger", emoji: "🎭", team: "village",
        ability: "At night, look at another player's card and become that role (and team). Seer, Robber, Troublemaker or Drunk: do that action right away. Werewolf, Minion or Mason: wake again with them. Insomniac: wake again right after the Insomniac.",
        tips: "You are whatever you copied - play that role's game. If you copied a Werewolf, you are a werewolf.",
    },
    werewolf: {
        id: "werewolf", name: "Werewolf", emoji: "🐺", team: "werewolf",
        ability: "Wake with the other Werewolves and see each other. A lone Werewolf may look at one center card.",
        tips: "Survive the vote. Claim a believable village role - a role you saw in the center is a safe claim. Don't defend your fellow wolf too obviously.",
    },
    minion: {
        id: "minion", name: "Minion", emoji: "😈", team: "werewolf",
        ability: "See who the Werewolves are (they don't know you). You win with them - even if you die. With no Werewolves among the players, you win if anyone other than you dies.",
        tips: "Protect the wolves: draw suspicion onto yourself or a villager. Dying is fine for you as long as no werewolf dies.",
    },
    mason: {
        id: "mason", name: "Mason", emoji: "🧱", team: "village",
        ability: "Wake with the other Mason and see each other.",
        tips: "Two Masons vouch for each other. If you were the only Mason awake, the other Mason card is in the center - useful for catching liars who claim Mason.",
    },
    seer: {
        id: "seer", name: "Seer", emoji: "🔮", team: "village",
        ability: "You may look at another player's card, or at two of the center cards.",
        tips: "Your info is gold, but the Robber or Troublemaker may have moved the card you saw after you looked.",
    },
    robber: {
        id: "robber", name: "Robber", emoji: "🦹", team: "village",
        ability: "You may swap your card with another player's card, then look at your new card. You are now that role (but don't do its night action).",
        tips: "If you stole a Werewolf card, you ARE a werewolf now and win with the werewolves. The player you robbed became the Robber (village).",
    },
    troublemaker: {
        id: "troublemaker", name: "Troublemaker", emoji: "🃏", team: "village",
        ability: "You may swap the cards of two other players without looking at them.",
        tips: "The two players you swapped don't know they changed teams. Revealing the swap can flush out werewolves.",
    },
    drunk: {
        id: "drunk", name: "Drunk", emoji: "🍺", team: "village",
        ability: "Swap your card with a center card without looking at your new card.",
        tips: "You don't know what you are now. You might even be a werewolf.",
    },
    insomniac: {
        id: "insomniac", name: "Insomniac", emoji: "😴", team: "village",
        ability: "At the end of the night, look at your own card to see if it changed.",
        tips: "If your card changed, someone (Robber or Troublemaker) touched it - that's a strong clue.",
    },
    villager: {
        id: "villager", name: "Villager", emoji: "🧑‍🌾", team: "village",
        ability: "No special ability.",
        tips: "You have no night info - listen for contradictions in the claims.",
    },
    hunter: {
        id: "hunter", name: "Hunter", emoji: "🏹", team: "village",
        ability: "If you die, the player you voted for dies too.",
        tips: "Your vote is deadly if you're voted out - aim it at your best werewolf suspect.",
    },
    tanner: {
        id: "tanner", name: "Tanner", emoji: "💀", team: "tanner",
        ability: "You hate your job and win only if you die. If you die and no Werewolf dies, the Werewolves can't win.",
        tips: "Get yourself voted out - act a bit suspicious, but not so obviously that people smell a Tanner.",
    },
};

/** Order roles wake in during the night */
export const NIGHT_ORDER: RoleId[] = [
    "doppelganger", "werewolf", "minion", "mason", "seer", "robber", "troublemaker", "drunk", "insomniac",
];

export const ROLE_IDS = Object.keys(ROLES) as RoleId[];

export function roleName(id: RoleId): string {
    return ROLES[id].name;
}

/** Parse a role from text: "werewolf", "Doppelganger", "Doppelgänger", "masons" */
export function parseRole(text: string): RoleId | undefined {
    const clean = text.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/s$/, "");
    return ROLE_IDS.find(id => id === clean || ROLES[id].name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "") === clean);
}
