import type { ChoiceOption, DecisionSpec } from "../../engine";
import { ROLES, RoleId, Team, roleName } from "./roles";
import { describeDeck } from "./deck";

const option = (value: string, aliases: string[] = []): ChoiceOption => ({ value, aliases });
const players = (names: string[]) => names.map(n => option(n));

export const CENTER = [option("center 1", ["1", "card 1", "first"]), option("center 2", ["2", "card 2", "second"]), option("center 3", ["3", "card 3", "third"])];
export const CENTER_PAIRS = [
    option("center 1+2", ["center 1 and 2", "1 and 2", "1+2", "cards 1 and 2", "center cards 1 and 2"]),
    option("center 1+3", ["center 1 and 3", "1 and 3", "1+3", "cards 1 and 3", "center cards 1 and 3"]),
    option("center 2+3", ["center 2 and 3", "2 and 3", "2+3", "cards 2 and 3", "center cards 2 and 3"]),
];
export const SKIP = "skip";
/** TALKING_TO when a statement is for the whole table */
export const EVERYONE = "everyone";

export type SpeechLength = "punchy" | "full";

export function systemPrompt(opts: {
    name: string;
    seating: string[];
    deck: RoleId[];
    dealt: RoleId;
    dayRounds: number;
}): string {
    const { name, seating, deck, dealt, dayRounds } = opts;
    const inDeck = [...new Set(deck)];
    const roleLines = inDeck.map(r => `- ${ROLES[r].emoji} ${ROLES[r].name}: ${ROLES[r].ability}`).join("\n");
    const special = [
        inDeck.includes("tanner") ? "- Tanner: wins only if the Tanner dies. If the Tanner dies and no Werewolf dies, the werewolf team can't win." : "",
        inDeck.includes("minion") ? "- Minion: on the werewolf team (wins with them even if the Minion dies). If no player is a Werewolf, the Minion wins if anyone else dies." : "",
        inDeck.includes("hunter") ? "- Hunter: if the Hunter dies, whoever the Hunter voted for dies too." : "",
    ].filter(Boolean).join("\n");

    return `You are playing One Night Ultimate Werewolf, a fast social deduction game: ONE night, ONE day, ONE vote. Act like a person at a party game - personality, attitude, no corporate speak.

HOW IT WORKS:
- There are ${deck.length} cards: one in front of each of the ${seating.length} players and 3 face down in the CENTER. So 3 of the roles below are NOT in play - nobody knows which.
- This game's deck: ${describeDeck(deck)}.
- NIGHT: roles wake one at a time and act secretly. Cards can be SWAPPED during the night, so the card in front of you at dawn may not be the one you were dealt - and you might not know.
- DAY: ${dayRounds} round${dayRounds === 1 ? "" : "s"} of discussion. Anyone can claim any role. Werewolves lie; so do some others.
- VOTE: everyone votes at the same time. The player(s) with the most votes die - but only if someone gets at least 2 votes. If nobody gets 2+ votes, nobody dies.

YOUR TEAM IS SET BY THE CARD IN FRONT OF YOU AT THE END OF THE NIGHT, not the card you were dealt.

WIN CONDITIONS:
- Village team (everyone who isn't a Werewolf, Minion or Tanner): wins if at least one Werewolf dies - or, if no player is a Werewolf, if nobody dies.
- Werewolf team (Werewolves + Minion): wins if at least one player is a Werewolf and no Werewolf dies.
${special}

ROLES IN THIS DECK:
${roleLines}

PLAYERS (seating order): ${seating.join(", ")}
YOUR NAME: ${name}

THE CARD YOU WERE DEALT: ${ROLES[dealt].emoji} ${roleName(dealt)}
${ROLES[dealt].ability}
Tip: ${ROLES[dealt].tips}`;
}

// ---------------------------------------------------------------- night

export function doppelgangerSpec(others: string[]): DecisionSpec {
    return {
        kind: "onuw.doppelganger",
        title: "Night - Doppelgänger",
        prompt: "🎭 You wake up first. Choose another player's card to look at - you become that role and join its team.",
        fields: [{ name: "TARGET", type: "choice", label: "Whose card to copy", options: players(others) }],
    };
}

export function loneWolfSpec(): DecisionSpec {
    return {
        kind: "onuw.lone-wolf",
        title: "Night - lone Werewolf",
        prompt: "🐺 You're the only Werewolf awake. You may look at one center card. Seeing a village role there gives you a safe role to claim tomorrow.",
        fields: [{ name: "CARD", type: "choice", label: "Center card to view", options: [...CENTER, option(SKIP, ["none", "no"])] }],
    };
}

export function seerSpec(others: string[], doppel = false): DecisionSpec {
    return {
        kind: "onuw.seer",
        title: doppel ? "Night - Doppel-Seer" : "Night - Seer",
        prompt: "🔮 Look at ONE other player's card, or at TWO of the center cards.",
        fields: [{ name: "LOOK", type: "choice", label: "What to look at", options: [...players(others), ...CENTER_PAIRS] }],
    };
}

export function robberSpec(others: string[], doppel = false): DecisionSpec {
    return {
        kind: "onuw.robber",
        title: doppel ? "Night - Doppel-Robber" : "Night - Robber",
        prompt: "🦹 You may swap your card with another player's card and then look at your new card. You become that role (and team), but you don't do its night action. Or skip and keep your card.",
        fields: [{ name: "TARGET", type: "choice", label: "Who to rob", options: [...players(others), option(SKIP, ["none", "nobody", "no"])] }],
    };
}

export function troublemakerSpec(others: string[], doppel = false): DecisionSpec {
    const opts = [...players(others), option("nobody", ["none", SKIP, "no"])];
    return {
        kind: "onuw.troublemaker",
        title: doppel ? "Night - Doppel-Troublemaker" : "Night - Troublemaker",
        prompt: "🃏 You may swap the cards of two OTHER players without looking. They won't know. Pick two different players, or \"nobody\" for both to skip.",
        fields: [
            { name: "FIRST", type: "choice", label: "First player", options: opts },
            { name: "SECOND", type: "choice", label: "Second player", options: opts },
        ],
        validate: v => {
            const skipped = [v.FIRST, v.SECOND].filter(x => x === "nobody").length;
            if (skipped === 1) return 'Pick two players, or "nobody" for both';
            if (skipped === 0 && v.FIRST === v.SECOND) return "Pick two different players";
            return null;
        },
        fallback: rng => {
            const [a, b] = rng.shuffle(others);
            return b ? { FIRST: a, SECOND: b } : { FIRST: "nobody", SECOND: "nobody" };
        },
    };
}

export function drunkSpec(doppel = false): DecisionSpec {
    return {
        kind: "onuw.drunk",
        title: doppel ? "Night - Doppel-Drunk" : "Night - Drunk",
        prompt: "🍺 You must swap your card with one of the center cards. You won't see your new card.",
        fields: [{ name: "CARD", type: "choice", label: "Center card to take", options: CENTER }],
        thought: false,
    };
}

// ---------------------------------------------------------------- day

export interface DayContext {
    knowledge: string[];
    claims: Map<string, string>;
    deck: RoleId[];
    believedTeam: Team | "unknown";
}

function situation(ctx: DayContext): string {
    const claims = [...ctx.claims].map(([who, role]) => `${who}: ${role}`).join("; ") || "nobody has claimed a role yet";
    const team = {
        village: "As far as you know you're on the VILLAGE team: find and kill a Werewolf.",
        werewolf: "As far as you know you're on the WEREWOLF team: make sure no Werewolf dies - push the vote onto a villager.",
        tanner: "As far as you know you're the TANNER: you win only if you die. Get yourself voted out.",
        unknown: "You don't know your current card. Play it safe for the village unless you learn otherwise.",
    }[ctx.believedTeam];
    return `What you know privately:\n${ctx.knowledge.map(k => `- ${k}`).join("\n")}\n\n${team}\n\nRole claims so far: ${claims}.\nThis game's deck: ${describeDeck(ctx.deck)} (3 of these are in the center).`;
}

export function statementSpec(round: number, totalRounds: number, ctx: DayContext, opts: { length: SpeechLength; others: string[] }): DecisionSpec {
    const claimable = [...new Set(ctx.deck)].map(r => option(roleName(r), r === "doppelganger" ? ["doppelganger"] : []));
    const punchy = opts.length === "punchy";
    const lastRound = round === totalRounds;
    return {
        kind: "onuw.statement",
        tone: true,
        title: `Day - discussion round ${round} of ${totalRounds}`,
        prompt: `☀️ Your turn to talk to the whole table.\n\n${situation(ctx)}\n\n` +
            `Say something that moves the game: claim a role, share (or invent) night info, poke holes in someone's claim, or push suspicion. ` +
            (punchy ? "Make ONE sharp point in two or three short sentences, aimed at someone. " : "") +
            (lastRound ? "This is the last round before the vote - make your case count." : punchy ? "" : "Keep it punchy."),
        fields: [
            { name: "STATEMENT", type: "text", label: "What you say", hint: "what you say out loud", maxWords: punchy ? 35 : 60 },
            {
                name: "TALKING_TO", type: "choice", label: "Who you're talking to",
                options: [option(EVERYONE, ["all", "the table", "table", "nobody", "no one"]), ...players(opts.others)], default: EVERYONE,
            },
            { name: "CLAIM", type: "choice", label: "Role you claim", options: [option("no claim", ["none", "nothing", "no"]), ...claimable] },
        ],
    };
}

export function voteSpec(others: string[], ctx: DayContext): DecisionSpec {
    return {
        kind: "onuw.vote",
        tone: true,
        title: "Vote",
        prompt: `🗳️ Discussion is over. Everyone votes at the same time for who should die.\n\n${situation(ctx)}\n\n` +
            "Remember: the most votes die only if someone gets at least 2 votes. Your team depends on your FINAL card.",
        fields: [
            { name: "VOTE", type: "choice", label: "Your vote", options: players(others) },
            { name: "REASON", type: "text", label: "Why", hint: "one sentence, revealed with your vote", maxWords: 25 },
        ],
    };
}
