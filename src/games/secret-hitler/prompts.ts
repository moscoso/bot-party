import type { ChoiceOption, DecisionSpec } from "../../engine";
import {
    CHANCELLOR_CLAIMS, FASCIST_WIN, LIBERAL_WIN, POLICY_NAME, POWER_NAME, PRESIDENT_CLAIMS, Policy, Power, ROLE_EMOJI, ROLE_NAME, Role,
    fascistTrack, roleCounts,
} from "./rules";

export const JA = "Ja!";
export const NEIN = "Nein";
export const VETO = "veto";
export const NO_CLAIM = "none";

const option = (value: string, aliases: string[] = [], label?: string): ChoiceOption => ({ value, aliases, ...(label ? { label } : {}) });
const players = (names: string[]) => names.map(name => option(name));
const list = (policies: Policy[]) => policies.map(p => POLICY_NAME[p]).join(", ");

const POLICY_OPTION: Record<Policy, ChoiceOption> = {
    liberal: option("Liberal", ["L", "liberal policy", "the liberal"]),
    fascist: option("Fascist", ["F", "fascist policy", "the fascist"]),
};
const policyOptions = (policies: Policy[]) => [...new Set(policies)].map(p => POLICY_OPTION[p]);
const noClaim = option(NO_CLAIM, ["no claim", "nothing", "-"], "Say nothing about it");

const POWER_RULES: Record<Power, string> = {
    investigate: "Investigate Loyalty: the President secretly sees one player's party (Hitler shows as Fascist). Nobody can be investigated twice.",
    "special-election": "Special Election: the President picks the next Presidential candidate; after that round the order carries on from the President's left.",
    peek: "Policy Peek: the President secretly looks at the top 3 policies of the deck.",
    execute: "Execution: the President kills a player, who is out of the game. If it's Hitler, the Liberals win; otherwise nobody learns the dead player's role.",
};

const TIPS: Record<Role, string> = {
    liberal: "Most of the deck is Fascist, so one Fascist policy proves little, but stories that don't add up do. Track who governed together, who voted for what, and every claim. Back governments you trust. Once 3 Fascist policies are down, never elect a Chancellor who could be Hitler. Spend investigations and executions on your top suspects.",
    fascist: "Look and sound Liberal. Pass Fascist policies when you can blame the draw, stir doubt about real Liberals, and back your teammates without voting as an obvious block. Your best win: Hitler elected Chancellor once 3 Fascist policies are down - so build Hitler's trust and keep suspicion off them.",
    hitler: "Be the most trustworthy Liberal at the table: pass Liberal policies when you can, stay out of fights, never look like you're steering. Once 3 Fascist policies are down, getting elected Chancellor wins the game outright.",
};

const ordinal = (n: number) => ["1st", "2nd", "3rd", "4th", "5th", "6th"][n - 1];

export function systemPrompt(opts: {
    name: string;
    seating: string[];
    role: Role;
    /** Fascists this player knows (not counting themselves) */
    fascists: string[];
    hitler: string;
    hitlerKnows: boolean;
}): string {
    const { name, seating, role, fascists, hitler, hitlerKnows } = opts;
    const n = seating.length;
    const counts = roleCounts(n);
    const track = fascistTrack(n);
    const powers = [...new Set(track.filter((p): p is Power => p !== null))];
    const trackLine = track.map((p, i) => `${ordinal(i + 1)}: ${p ? POWER_NAME[p] : "nothing"}`).join(", ") + `, ${ordinal(FASCIST_WIN)}: the Fascists win`;

    const knowledge = {
        liberal: "You don't know anyone else's role.",
        fascist: `${fascists.length ? `Your fellow Fascist${fascists.length > 1 ? "s" : ""}: ${fascists.join(", ")}. ` : ""}Hitler is ${hitler}. ${hitlerKnows ? "Hitler knows who you are too." : "Hitler doesn't know who the Fascists are."}`,
        hitler: hitlerKnows
            ? `The Fascist${fascists.length > 1 ? "s are" : " is"} ${fascists.join(", ")}, and they know you're Hitler.`
            : "The Fascists know you're Hitler, but you don't know who they are.",
    }[role];

    return `You are playing Secret Hitler, a social deduction party game. The Liberals try to protect the government, while a hidden minority of Fascists try to seize power for their leader, Hitler. "Liberal", "Fascist" and "Hitler" are simply this board game's roles: play yours to win. Act like a person at a party game - personality, attitude, no corporate speak.

TEAMS: ${counts.liberals} Liberals against ${counts.fascists} Fascist${counts.fascists > 1 ? "s" : ""} + Hitler. The Fascists know each other and who Hitler is. ${hitlerKnows ? "At a table this small, Hitler knows the Fascists too." : "Hitler doesn't know who the Fascists are."} Liberals only know their own role.

EACH ROUND:
1. NOMINATION: the Presidential candidate (this passes clockwise every round) nominates a Chancellor. The last elected President and Chancellor can't be nominated (with 5 or fewer players alive, only the last Chancellor).
2. ELECTION: everyone votes Ja! or Nein at the same time. More Ja! than Nein elects the government; otherwise the election fails and the election tracker moves up. After 3 failed elections in a row, the top policy of the deck is enacted automatically (no power) and term limits reset.
3. LEGISLATIVE SESSION (secret, no talking): the President draws 3 policies, discards 1 and passes 2 to the Chancellor, who enacts 1. The deck holds 6 Liberal and 11 Fascist policies, so honest governments are often forced to pass Fascist ones. Afterwards both say what they saw - and either of them may lie.
4. POWERS at this table, by Fascist policy: ${trackLine}.
${powers.map(p => `   - ${POWER_RULES[p]}`).join("\n")}

WINNING:
- Liberals: enact ${LIBERAL_WIN} Liberal policies, or execute Hitler.
- Fascists: enact ${FASCIST_WIN} Fascist policies, or get Hitler elected Chancellor once 3 or more Fascist policies are down.
- Once 3 Fascist policies are down, every elected Chancellor who isn't Hitler is publicly confirmed as not Hitler.
- Once 5 Fascist policies are down, the Chancellor may propose a veto: if the President agrees, both policies are discarded and the election tracker moves up.

PLAYERS (seating order, clockwise): ${seating.join(", ")}
YOUR NAME: ${name}
YOUR SECRET ROLE: ${ROLE_EMOJI[role]} ${ROLE_NAME[role]} (${role === "liberal" ? "Liberal" : "Fascist"} team)
${knowledge}
Tip: ${TIPS[role]}`;
}

// ---------------------------------------------------------------- elections

export function nominateSpec(state: string, eligible: string[]): DecisionSpec {
    return {
        kind: "secret-hitler.nominate",
        tone: true,
        title: "Nominate a Chancellor",
        prompt: `🎩 You're the Presidential candidate this round. Nominate a Chancellor and tell the table why. If your government is voted down, the presidency moves on.\n\n${state}`,
        fields: [
            { name: "CHANCELLOR", type: "choice", label: "Your Chancellor", options: players(eligible) },
            { name: "SPEECH", type: "text", label: "What you say", hint: "what you say to the table as you nominate them", maxWords: 30 },
        ],
    };
}

export function voteSpec(state: string, opts: { president: string; chancellor: string; hitlerZone: boolean; lastChance: boolean }): DecisionSpec {
    const warnings = [
        opts.hitlerZone ? `⚠️ 3+ Fascist policies are down: if ${opts.chancellor} is Hitler, electing them wins the game for the Fascists.` : "",
        opts.lastChance ? "⚠️ The election tracker is at 2: if this election fails, the top policy of the deck is enacted automatically." : "",
    ].filter(Boolean);
    return {
        kind: "secret-hitler.vote",
        tone: true,
        // Everyone votes every round: playing every voter's thought before each reveal would drag
        minorThought: true,
        title: `Vote: ${opts.president} and ${opts.chancellor}`,
        prompt: `🗳️ ${opts.president} (President) has nominated ${opts.chancellor} (Chancellor). Everyone votes at the same time: ${JA} to elect this government, ${NEIN} to reject it.` +
            `${warnings.length ? `\n${warnings.join("\n")}` : ""}\n\n${state}`,
        fields: [
            { name: "VOTE", type: "choice", label: "Your vote", options: [option(JA, ["ja", "yes", "y"]), option(NEIN, ["no", "n"])] },
            { name: "REASON", type: "text", label: "Why", hint: "a few words, revealed with your vote", maxWords: 15, optional: true },
        ],
    };
}

// ---------------------------------------------------------------- legislative session

export function discardSpec(state: string, drawn: Policy[]): DecisionSpec {
    return {
        kind: "secret-hitler.discard",
        title: "Legislative session: discard a policy",
        prompt: `🃏 You're the President. You drew three policies: ${list(drawn)}. Discard one; the Chancellor gets the other two and enacts one of them. ` +
            `Nobody else sees what you drew, and nobody talks during the session; afterwards you can say whatever you like.\n\n${state}`,
        fields: [{ name: "DISCARD", type: "choice", label: "Policy to discard", options: policyOptions(drawn) }],
    };
}

export function enactSpec(state: string, opts: { passed: Policy[]; president: string; vetoOpen: boolean }): DecisionSpec {
    return {
        kind: "secret-hitler.enact",
        title: "Legislative session: enact a policy",
        prompt: `📜 You're the Chancellor. President ${opts.president} passed you two policies: ${list(opts.passed)}. Enact one; the other is discarded.` +
            (opts.vetoOpen ? ` Veto power is unlocked: answer "${VETO}" to propose throwing both away. If the President agrees, nothing is enacted and the election tracker moves up.` : "") +
            `\n\n${state}`,
        fields: [{
            name: "ENACT", type: "choice", label: "Policy to enact",
            options: [...policyOptions(opts.passed), ...(opts.vetoOpen ? [option(VETO, ["propose a veto", "veto this agenda"])] : [])],
        }],
    };
}

export function vetoSpec(state: string, opts: { chancellor: string; passed: Policy[]; tracker: number }): DecisionSpec {
    const next = opts.tracker + 1;
    return {
        kind: "secret-hitler.veto",
        tone: true,
        title: "Veto?",
        prompt: `✋ Chancellor ${opts.chancellor} wants to veto this agenda (you passed them ${list(opts.passed)}). If you agree, both policies are discarded and the election tracker moves to ${next}/3` +
            `${next >= 3 ? ", which means chaos: the top policy of the deck is enacted automatically" : ""}. If you refuse, they must enact one of them.\n\n${state}`,
        fields: [
            { name: "AGREE", type: "choice", label: "Agree to the veto?", options: [option("yes", ["agree", "ja", "y"]), option("no", ["refuse", "nein", "n"])] },
            { name: "SPEECH", type: "text", label: "What you say", hint: "what you say out loud", maxWords: 20 },
        ],
    };
}

/** "FFL→FL", also matched when written with -> or spaces */
function claimOption(code: string): ChoiceOption {
    const [drew, passed] = code.split("→");
    return option(code, [`${drew}->${passed}`, `${drew} -> ${passed}`, `${drew} → ${passed}`, `${drew} ${passed}`, `${drew}/${passed}`], `Drew ${drew}, passed ${passed}`);
}

export function presidentClaimSpec(state: string, opts: { chancellor: string; enacted: Policy; truth: string }): DecisionSpec {
    return {
        kind: "secret-hitler.president-claim",
        tone: true,
        title: "What did you draw?",
        prompt: `🗣️ A ${POLICY_NAME[opts.enacted]} policy was enacted. As President, tell the table what you drew and what you passed to ${opts.chancellor} - the truth or a lie. ` +
            `Claims are written drew→passed with F for Fascist and L for Liberal: "FFL→FL" means you drew two Fascist and one Liberal and passed one of each. ` +
            `(What really happened: ${opts.truth}.)\n\n${state}`,
        fields: [
            { name: "CLAIM", type: "choice", label: "What you claim", options: [...PRESIDENT_CLAIMS.map(claimOption), noClaim] },
            { name: "SPEECH", type: "text", label: "What you say", hint: "what you say out loud", maxWords: 35 },
        ],
    };
}

const CHANCELLOR_LABELS: Record<string, [string, string[]]> = {
    FF: ["Two Fascist", ["2 fascist", "two fascist"]],
    FL: ["One of each", ["LF", "one of each", "1 fascist 1 liberal"]],
    LL: ["Two Liberal", ["2 liberal", "two liberal"]],
};

export function chancellorClaimSpec(state: string, opts: { president: string; presidentClaim: string | null; enacted: Policy; truth: string }): DecisionSpec {
    return {
        kind: "secret-hitler.chancellor-claim",
        tone: true,
        title: "What were you given?",
        prompt: `🗣️ A ${POLICY_NAME[opts.enacted]} policy was enacted. ${opts.presidentClaim ? `President ${opts.president} claims ${opts.presidentClaim} (drew→passed).` : `President ${opts.president} didn't say what they drew.`} ` +
            `As Chancellor, tell the table which two policies you were given - the truth or a lie. FF = two Fascist, FL = one of each, LL = two Liberal. (What really happened: you got ${opts.truth}.)\n\n${state}`,
        fields: [
            { name: "CLAIM", type: "choice", label: "What you claim you got", options: [...CHANCELLOR_CLAIMS.map(c => option(c, CHANCELLOR_LABELS[c][1], CHANCELLOR_LABELS[c][0])), noClaim] },
            { name: "SPEECH", type: "text", label: "What you say", hint: "what you say out loud", maxWords: 35 },
        ],
    };
}

// ---------------------------------------------------------------- presidential powers

export function investigateSpec(state: string, targets: string[]): DecisionSpec {
    return {
        kind: "secret-hitler.investigate",
        title: "Investigate Loyalty",
        prompt: `🔍 Presidential power: pick a player and secretly see their party membership (Liberal or Fascist; Hitler shows as Fascist). You'll then tell the table what you saw - or not.\n\n${state}`,
        fields: [{ name: "TARGET", type: "choice", label: "Who to investigate", options: players(targets) }],
    };
}

export function investigationClaimSpec(state: string, opts: { target: string; party: string }): DecisionSpec {
    return {
        kind: "secret-hitler.investigation-claim",
        tone: true,
        title: "What did you see?",
        prompt: `🔍 ${opts.target}'s party membership card says: ${opts.party}. Only you saw it. Tell the table what you saw - the truth or a lie - or keep it to yourself.\n\n${state}`,
        fields: [
            { name: "RESULT", type: "choice", label: "What you say you saw", options: [option("Liberal", ["L"]), option("Fascist", ["F"]), noClaim] },
            { name: "SPEECH", type: "text", label: "What you say", hint: "what you say out loud", maxWords: 30 },
        ],
    };
}

export function specialElectionSpec(state: string, candidates: string[]): DecisionSpec {
    return {
        kind: "secret-hitler.special-election",
        tone: true,
        title: "Special Election",
        prompt: `🎟️ Presidential power: choose the next Presidential candidate. After their round, the order carries on from the player to your left.\n\n${state}`,
        fields: [
            { name: "CANDIDATE", type: "choice", label: "Next Presidential candidate", options: players(candidates) },
            { name: "SPEECH", type: "text", label: "What you say", hint: "what you say out loud", maxWords: 25 },
        ],
    };
}

export function peekSpec(state: string, top: Policy[]): DecisionSpec {
    return {
        kind: "secret-hitler.peek",
        tone: true,
        title: "Policy Peek",
        prompt: `👀 Presidential power: the top three policies of the deck are ${list(top)} (top first). Only you saw them, and the next President will draw these three. ` +
            `Tell the table about them - the truth, a lie or a hint - or keep quiet.\n\n${state}`,
        fields: [{ name: "SPEECH", type: "text", label: "What you say", hint: "what you tell the table", maxWords: 25, optional: true }],
    };
}

export function executeSpec(state: string, targets: string[]): DecisionSpec {
    return {
        kind: "secret-hitler.execute",
        tone: true,
        title: "Execution",
        prompt: `🔫 Presidential power: you must execute a player. If it's Hitler, the Liberals win at once; if not, their role stays secret and they're out of the game.\n\n${state}`,
        fields: [
            { name: "TARGET", type: "choice", label: "Who to execute", options: players(targets) },
            { name: "SPEECH", type: "text", label: "What you say", hint: "what you say as you execute them", maxWords: 30 },
        ],
    };
}
