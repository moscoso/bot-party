import type { PlayerId, Rng } from "../../engine";

export type Team = "red" | "blue";
export type CardColor = Team | "neutral" | "assassin";

export interface WordCard {
    word: string;
    color: CardColor;
    revealed: boolean;
    revealedBy?: Team;
}

export interface Board {
    cards: WordCard[];
    /** The team with 9 words, which plays first */
    first: Team;
}

export const TEAM_NAME: Record<Team, string> = { red: "Red", blue: "Blue" };
export const TEAM_EMOJI: Record<Team, string> = { red: "🟥", blue: "🟦" };
export const COLOR_EMOJI: Record<CardColor, string> = { red: "🟥", blue: "🟦", neutral: "⬜", assassin: "💀" };

export function other(team: Team): Team {
    return team === "red" ? "blue" : "red";
}

/** 25 words: 9 for the first team, 8 for the other, 7 innocent bystanders, 1 assassin */
export function makeBoard(pool: readonly string[], rng: Rng): Board {
    const words = rng.shuffle(pool).slice(0, 25);
    if (words.length < 25) throw new Error("Need at least 25 words");
    const first: Team = rng.chance(0.5) ? "red" : "blue";
    const colors: CardColor[] = rng.shuffle([
        ...Array<CardColor>(9).fill(first),
        ...Array<CardColor>(8).fill(other(first)),
        ...Array<CardColor>(7).fill("neutral"),
        "assassin",
    ]);
    return { cards: words.map((word, i) => ({ word, color: colors[i], revealed: false })), first };
}

export interface Teams {
    members: Record<Team, PlayerId[]>;
    spymaster: Record<Team, PlayerId>;
}

/**
 * Alternate seating: seats 1, 3, 5... are Red and 2, 4, 6... are Blue; the first seat of each team
 * (seats 1 and 2) is its spymaster. Random seating shuffles first.
 */
export function assignTeams(players: PlayerId[], seating: "alternate" | "random", rng: Rng): Teams {
    if (players.length < 4) throw new Error("Codenames needs at least 4 players (two teams of two)");
    const order = seating === "random" ? rng.shuffle(players) : players;
    const members: Record<Team, PlayerId[]> = {
        red: order.filter((_, i) => i % 2 === 0),
        blue: order.filter((_, i) => i % 2 === 1),
    };
    return { members, spymaster: { red: members.red[0], blue: members.blue[0] } };
}

export function teamOf(teams: Teams, player: PlayerId): Team {
    return teams.members.red.includes(player) ? "red" : "blue";
}

export function remaining(board: Board, team: Team): number {
    return board.cards.filter(c => c.color === team && !c.revealed).length;
}

export function hiddenWords(board: Board): string[] {
    return board.cards.filter(c => !c.revealed).map(c => c.word);
}

const letters = (w: string) => w.toLowerCase().replace(/[^a-z]/g, "");
const stem = (w: string) => letters(w).replace(/(ing|ed|es|s)$/, "");

/**
 * Official clue rules we can check: one word, not a word visible on the board, not a form of one
 * (CATS for CAT), and not a compound built from one (HORSESHOE for HORSE).
 */
export function clueProblem(clue: string, board: Board): string | null {
    const c = clue.trim();
    if (!/^[A-Za-z][A-Za-z'-]*$/.test(c)) return `The clue must be one single word (got "${clue}")`;
    for (const word of hiddenWords(board)) {
        const [a, b] = [letters(c), letters(word)];
        if (a === b || stem(a) === stem(b)) return `"${c}" is (a form of) ${word}, which is on the board`;
        const [short, long] = a.length <= b.length ? [a, b] : [b, a];
        if (short.length >= 4 && (long.startsWith(short) || long.endsWith(short))) return `"${c}" is a compound or part of ${word}, which is on the board`;
    }
    return null;
}

/** Guesses allowed this turn: number + 1, or no limit for 0 / unlimited */
export function maxGuesses(number: string): number {
    const n = Number(number);
    return Number.isInteger(n) && n > 0 ? n + 1 : Infinity;
}

export interface GuessResult {
    card: WordCard;
    outcome: "correct" | "opponent" | "neutral" | "assassin";
    winner?: Team;
    reason?: string;
}

/** Touch a word for `team`. Revealing a team's last word wins it the game, whoever touched it. */
export function reveal(board: Board, word: string, team: Team): GuessResult {
    const card = board.cards.find(c => c.word === word && !c.revealed);
    if (!card) throw new Error(`"${word}" isn't a hidden word on the board`);
    card.revealed = true;
    card.revealedBy = team;

    const outcome: GuessResult["outcome"] =
        card.color === team ? "correct" : card.color === "assassin" ? "assassin" : card.color === "neutral" ? "neutral" : "opponent";
    if (outcome === "assassin") {
        return { card, outcome, winner: other(team), reason: `${TEAM_NAME[team]} touched the assassin (${word})` };
    }
    for (const t of [team, other(team)] as Team[]) {
        if (remaining(board, t) === 0) {
            const reason = t === team
                ? `${TEAM_NAME[t]} found all their agents`
                : `${TEAM_NAME[team]} revealed ${TEAM_NAME[t]}'s last agent for them`;
            return { card, outcome, winner: t, reason };
        }
    }
    return { card, outcome };
}

/**
 * Operatives talk it over; the most suggested word is played. Ties go to the lead operative's
 * pick if it's among them, otherwise to the earliest suggestion among the tied.
 */
export function pickGuess(suggestions: Array<{ playerId: PlayerId; guess: string }>, lead: PlayerId): string {
    const counts = new Map<string, number>();
    for (const s of suggestions) counts.set(s.guess, (counts.get(s.guess) ?? 0) + 1);
    const top = Math.max(...counts.values());
    const tied = [...counts].filter(([, n]) => n === top).map(([g]) => g);
    const leadPick = suggestions.find(s => s.playerId === lead)?.guess;
    if (leadPick && tied.includes(leadPick)) return leadPick;
    return suggestions.find(s => tied.includes(s.guess))!.guess;
}
