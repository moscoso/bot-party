import type { DecisionSpec } from "../../engine";
import { Board, CardColor, TEAM_EMOJI, TEAM_NAME, Team, clueProblem, other, remaining } from "./rules";

export const STOP = "STOP";
export const NUMBERS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "unlimited"];

export function systemPrompt(opts: {
    name: string;
    team: Team;
    spymaster: boolean;
    teammates: string[];
    opponents: string[];
    spymasters: Record<Team, string>;
}): string {
    const { name, team, spymaster, teammates, opponents, spymasters } = opts;
    const you = `${TEAM_EMOJI[team]} ${TEAM_NAME[team].toUpperCase()} team ${spymaster ? "SPYMASTER" : "operative"}`;
    const role = spymaster
        ? `YOUR JOB: you see the secret key - which words belong to your team, the other team, innocent bystanders, and the ASSASSIN.
Each turn you give a ONE-WORD clue and a number: how many of your words it connects. Your operatives only hear the clue.
- Connect as many of your words as you safely can; 2-3 is usually the sweet spot.
- Stay well away from the ASSASSIN and the other team's words - a clue that could point at them is a gift to the other team.
- Never hint with spelling, letters, rhymes or board positions, and don't react to your operatives' guesses.`
        : `YOUR JOB: you can't see the key. Your spymaster (${spymasters[team]}) gives a one-word clue and a number; you and your teammates guess which words it points to.
- You get up to the number + 1 guesses. A word of your color lets you keep going; any other color ends your turn.
- Touch the ASSASSIN and your team loses instantly. When unsure, stopping is often smart.
- Think about what your spymaster would avoid, and use earlier clues for words you haven't found yet.`;

    return `You are playing Codenames, a team word-association game. Keep table talk short, natural and fun.

HOW CODENAMES WORKS:
- 25 words on the table. The key assigns 9 to the team that goes first, 8 to the other team, 7 innocent bystanders and 1 ASSASSIN.
- Teams alternate turns: the spymaster gives a clue, the operatives guess.
- A team wins by revealing all of its words (even if the other team reveals the last one for them). Revealing the ASSASSIN loses immediately.

YOU ARE ${name}: the ${you}.
Your teammates: ${teammates.join(", ") || "none"}. The other team: ${opponents.join(", ")}.
Spymasters: Red ${spymasters.red}, Blue ${spymasters.blue}.

${role}`;
}

function revealedSummary(board: Board): string {
    const by = (color: CardColor) => board.cards.filter(c => c.revealed && c.color === color).map(c => c.word);
    const parts = [
        by("red").length ? `Red: ${by("red").join(", ")}` : "",
        by("blue").length ? `Blue: ${by("blue").join(", ")}` : "",
        by("neutral").length ? `bystanders: ${by("neutral").join(", ")}` : "",
    ].filter(Boolean);
    return parts.length ? parts.join(" | ") : "nothing yet";
}

function score(board: Board): string {
    return `Words left to find - Red: ${remaining(board, "red")}, Blue: ${remaining(board, "blue")}.`;
}

/** The key, for spymasters */
export function keyText(board: Board, team: Team): string {
    const hidden = (color: CardColor) => board.cards.filter(c => !c.revealed && c.color === color).map(c => c.word).join(", ") || "(none)";
    return `THE KEY (only spymasters see this):
- YOUR words still hidden (${TEAM_NAME[team]}): ${hidden(team)}
- OTHER team's words still hidden (${TEAM_NAME[other(team)]}): ${hidden(other(team))}
- Innocent bystanders still hidden: ${hidden("neutral")}
- ☠️ ASSASSIN: ${hidden("assassin")}
Already revealed: ${revealedSummary(board)}.
${score(board)}`;
}

export function clueSpec(board: Board, team: Team, history: string[]): DecisionSpec {
    return {
        kind: "codenames.clue",
        title: `Your clue, ${TEAM_NAME[team]} spymaster`,
        prompt: `${keyText(board, team)}

${history.length ? `Clues so far: ${history.join("; ")}.\n\n` : ""}Give ONE word and a number. The clue can't be a word on the board, a form of one, or part of one.
Number 0 or "unlimited" lets your operatives guess as many as they like.`,
        fields: [
            { name: "CLUE", type: "text", label: "Clue word", hint: "one single word, said out loud" },
            { name: "NUMBER", type: "choice", label: "Number", options: NUMBERS.map(n => ({ value: n, aliases: n === "unlimited" ? ["infinity", "∞", "unlimited guesses"] : [] })) },
            { name: "INTENDED", type: "text", label: "Words you mean (optional)", hint: "the board words you're pointing at, comma separated (kept secret)", optional: true },
        ],
        validate: v => clueProblem(v.CLUE, board),
        fallback: rng => {
            const safe = ["Thing", "Stuff", "Idea", "Place", "Object"].filter(w => !clueProblem(w, board));
            return { CLUE: safe.length ? rng.pick(safe) : "Hmm", NUMBER: "1", INTENDED: "" };
        },
    };
}

export function guessSpec(opts: {
    board: Board;
    team: Team;
    clue: string;
    number: string;
    guessesThisTurn: string[];
    guessesLeft: number;
    history: string[];
}): DecisionSpec {
    const { board, team, clue, number, guessesThisTurn, guessesLeft, history } = opts;
    const hidden = board.cards.filter(c => !c.revealed).map(c => c.word);
    const canStop = guessesThisTurn.length > 0;
    const left = guessesLeft === Infinity ? "as many as you like" : `${guessesLeft} more`;
    return {
        kind: "codenames.guess",
        tone: true,
        title: `Guess for "${clue}" ${number}`,
        prompt: `Your spymaster's clue: "${clue}" for ${number}.
${guessesThisTurn.length ? `This turn so far: ${guessesThisTurn.join(", ")}. You can make ${left} guess${guessesLeft === 1 ? "" : "es"}.` : `You must make at least one guess; you can make ${left}.`}

Hidden words: ${hidden.join(", ")}
Revealed: ${revealedSummary(board)}. ${score(board)}
${history.length ? `Earlier clues: ${history.join("; ")}.\n` : ""}
Pick the word you think the clue points to${canStop ? `, or ${STOP} to end your turn safely` : ""}. Your COMMENT is said out loud - the other team hears it too.`,
        fields: [
            { name: "GUESS", type: "choice", label: "Your pick", options: [...hidden.map(w => ({ value: w })), ...(canStop ? [{ value: STOP, aliases: ["pass", "end turn", "stop guessing"] }] : [])] },
            { name: "COMMENT", type: "text", label: "What you say", hint: "a quick line to your team", maxWords: 25 },
        ],
    };
}
