import {
    ConfigField, GameContext, GameDefinition, GameOutcome, GameRecord, GridCell, Moment, PlayerId, ReactionFrequency,
    SPECTATORS, collectReactions, only, reactionFrequencyField, readConfigFields, spokenWith,
} from "../../engine";
import * as P from "./prompts";
import {
    Board, COLOR_EMOJI, GuessResult, TEAM_EMOJI, TEAM_NAME, Team, Teams, assignTeams, makeBoard, maxGuesses, other, pickGuess,
    remaining, reveal,
} from "./rules";
import { STANDARD_WORDS, parseCustomWords } from "./words";

export * from "./rules";
export { STANDARD_WORDS, parseCustomWords } from "./words";

export interface CodenamesConfig {
    seating: "alternate" | "random";
    words: "standard" | "custom";
    customWords: string;
    reactionFrequency: ReactionFrequency;
    /** Resolved word pool */
    pool: string[];
}

const configFields = (): ConfigField[] => [
    {
        key: "seating", label: "Teams", type: "select", default: "alternate",
        options: [
            { value: "alternate", label: "Alternate seats - seats 1 and 2 are the spymasters" },
            { value: "random", label: "Random teams and spymasters" },
        ],
        help: "Alternate: seats 1, 3, 5... are Red and 2, 4, 6... are Blue; the first seat of each team gives the clues.",
    },
    {
        key: "words", label: "Words", type: "select", default: "standard",
        options: [{ value: "standard", label: `Standard (${STANDARD_WORDS.length} words)` }, { value: "custom", label: "Custom list" }],
    },
    { key: "customWords", label: "Custom words", type: "text", default: "", placeholder: "at least 25 words, comma separated", help: "Only used with the Custom list." },
    reactionFrequencyField("rare"),
];

export function createCodenames(): GameDefinition<CodenamesConfig> {
    return {
        id: "codenames",
        name: "Codenames",
        version: "2026.10.1",
        tagline: "Two spymasters, one-word clues, and an assassin hiding in the grid.",
        description: "Two teams race to find their agents among 25 words. Each team's spymaster sees the secret key and gives one-word clues; their operatives guess. Touch the assassin and your team loses on the spot.",
        rules: [
            "Two teams of 2+; each has a spymaster who sees the key and operatives who don't.",
            "25 words: 9 for the team that starts, 8 for the other, 7 bystanders, 1 assassin.",
            "Clue = one word + a number. It can't be (part of) a word on the board.",
            "Operatives get number + 1 guesses; any wrong color ends the turn.",
            "Find all your words to win - the assassin loses instantly.",
        ],
        minPlayers: 4,
        maxPlayers: 10,
        minutes: [4, 10],
        tags: ["teams", "word association", "clues"],
        configFields,
        presets: () => [
            { id: "classic", name: "Classic", description: "Alternate seats, standard words", config: { seating: "alternate", words: "standard", reactionFrequency: "rare" } },
            { id: "shuffle", name: "Shuffle teams", description: "Random teams and spymasters", config: { seating: "random", reactionFrequency: "sometimes" } },
        ],
        parseConfig(raw) {
            const base = readConfigFields(configFields(), raw) as Omit<CodenamesConfig, "pool">;
            const pool = base.words === "custom" ? parseCustomWords(base.customWords) : [...STANDARD_WORDS];
            return { ...base, pool };
        },
        run: ctx => new CodenamesGame(ctx).play(),
        findMoments,
    };
}

class CodenamesGame {
    private readonly board: Board;
    private readonly teams: Teams;
    private readonly history: Record<Team, string[]> = { red: [], blue: [] };
    private turn = 0;
    private readonly leadIndex: Record<Team, number> = { red: 0, blue: 0 };

    constructor(private readonly ctx: GameContext<CodenamesConfig>) {
        this.board = makeBoard(ctx.config.pool, ctx.rng);
        this.teams = assignTeams(ctx.players.map(p => p.id), ctx.config.seating, ctx.rng);
    }

    private name(id: PlayerId) {
        return this.ctx.name(id);
    }

    private teamOf(id: PlayerId): Team {
        return this.teams.members.red.includes(id) ? "red" : "blue";
    }

    private isSpymaster(id: PlayerId): boolean {
        return this.teams.spymaster.red === id || this.teams.spymaster.blue === id;
    }

    private label(id: PlayerId): string {
        const team = this.teamOf(id);
        return `${TEAM_EMOJI[team]} ${TEAM_NAME[team]} ${this.isSpymaster(id) ? "spymaster" : "operative"}`;
    }

    /** Public grid (only revealed colors) and keyed grid for spymasters and spectators */
    private emitGrid(showAll = false): void {
        const cells = (keyed: boolean): GridCell[] => this.board.cards.map(c => ({
            text: c.word,
            revealed: c.revealed,
            ...(c.revealed || keyed ? { color: c.color } : {}),
        }));
        this.ctx.emit("board.grid", { columns: 5, cells: cells(showAll) });
        if (!showAll) {
            this.ctx.emit("board.grid", { columns: 5, cells: cells(true) }, { visibility: only(this.teams.spymaster.red, this.teams.spymaster.blue) });
        }
    }

    private emitStatus(extra: Array<{ key: string; label: string; value: string }> = []): void {
        this.ctx.emit("board.status", {
            entries: [
                { key: "red", label: "🟥 Red left", value: String(remaining(this.board, "red")) },
                { key: "blue", label: "🟦 Blue left", value: String(remaining(this.board, "blue")) },
                ...extra,
            ],
        });
    }

    async play(): Promise<GameOutcome> {
        const { ctx, teams } = this;
        const spymasters = { red: this.name(teams.spymaster.red), blue: this.name(teams.spymaster.blue) };

        await ctx.brief(Object.fromEntries(ctx.players.map(p => {
            const team = this.teamOf(p.id);
            const spymaster = this.isSpymaster(p.id);
            return [p.id, {
                prompt: P.systemPrompt({
                    name: p.name,
                    team,
                    spymaster,
                    teammates: teams.members[team].filter(id => id !== p.id).map(id => this.name(id)),
                    opponents: teams.members[other(team)].map(id => this.name(id)),
                    spymasters,
                }),
                summary: `${TEAM_EMOJI[team]} You're the ${TEAM_NAME[team]} ${spymaster ? "spymaster - you can see the key" : "operative"}`,
            }];
        })));

        for (const p of ctx.players) ctx.emit("player.status", { playerId: p.id, label: this.label(p.id), team: this.teamOf(p.id) });
        this.emitGrid();
        this.emitStatus([{ key: "turn", label: "Turn", value: `${TEAM_EMOJI[this.board.first]} ${TEAM_NAME[this.board.first]}` }]);
        const first = this.board.first;
        ctx.narrate(`${TEAM_EMOJI[first]} ${TEAM_NAME[first]} goes first with 9 agents to find; ${TEAM_EMOJI[other(first)]} ${TEAM_NAME[other(first)]} has 8. Spymasters: ${spymasters.red} (Red) and ${spymasters.blue} (Blue).`);

        let team = first;
        for (;;) {
            const result = await this.playTurn(team);
            if (result?.winner) return this.finish(result.winner, result.reason!, result);
            team = other(team);
        }
    }

    private async playTurn(team: Team): Promise<GuessResult | undefined> {
        const { ctx, board, teams } = this;
        this.turn++;
        ctx.phase("turn", `Turn ${this.turn}: ${TEAM_EMOJI[team]} ${TEAM_NAME[team]}`);
        this.emitStatus([{ key: "turn", label: "Turn", value: `${TEAM_EMOJI[team]} ${TEAM_NAME[team]}` }]);

        // Spymaster's clue
        const spymaster = teams.spymaster[team];
        const clueValues = await ctx.decide(spymaster, P.clueSpec(board, team, this.history[team]));
        const clue = clueValues.CLUE.trim().toUpperCase();
        const number = clueValues.NUMBER;
        const intended = clueValues.INTENDED.split(/[,\n]/).map(w => w.trim().toUpperCase())
            .filter(w => board.cards.some(c => c.word === w));
        this.history[team].push(`"${clue}" ${number}`);
        ctx.say(spymaster, `${clue} - ${number}`, "statement", {
            label: "gives the clue",
            text: `${TEAM_EMOJI[team]} ${this.name(spymaster)} (spymaster): "${clue}" for ${number}`,
        });
        ctx.emit("codenames.clue", { team, clue, number, intended }, { visibility: SPECTATORS, text: `🔑 ${this.name(spymaster)} means: ${intended.join(", ") || "(didn't say)"}` });
        this.emitStatus([{ key: "turn", label: "Turn", value: `${TEAM_EMOJI[team]} ${TEAM_NAME[team]}` }, { key: "clue", label: "Clue", value: `${clue} ${number}` }]);

        // Spymasters keep a poker face: only operatives react
        await collectReactions(ctx, {
            authorId: spymaster,
            content: `${clue} for ${number}`,
            what: "clue",
            frequency: ctx.config.reactionFrequency,
            exclude: [teams.spymaster.red, teams.spymaster.blue],
        });

        // Operatives talk it over and guess
        const operatives = teams.members[team].filter(id => id !== spymaster);
        const lead = operatives[this.leadIndex[team]++ % operatives.length];
        const speakingOrder = [lead, ...operatives.filter(id => id !== lead)];
        const max = maxGuesses(number);
        const guesses: string[] = [];
        let correct = 0;
        let endedBy = "limit";

        while (guesses.length < max) {
            // Operatives speak in turn and hear each other (through their observations)
            const suggestions: Array<{ playerId: PlayerId; guess: string }> = [];
            for (const op of speakingOrder) {
                const v = await ctx.decide(op, P.guessSpec({
                    board, team, clue, number, guessesThisTurn: guesses, guessesLeft: max - guesses.length, history: this.history[team].slice(0, -1),
                }));
                suggestions.push({ playerId: op, guess: v.GUESS });
                ctx.say(op, v.COMMENT, "statement", {
                    ...spokenWith(v),
                    label: v.GUESS === P.STOP ? "wants to stop" : `suggests ${v.GUESS}`,
                    text: `💬 ${this.name(op)} [${v.GUESS === P.STOP ? "stop" : v.GUESS}]: "${v.COMMENT}"`,
                });
            }

            const choice = operatives.length > 1 ? pickGuess(suggestions, lead) : suggestions[0].guess;
            if (choice === P.STOP) {
                ctx.narrate(`✋ ${TEAM_NAME[team]} stops guessing.`);
                endedBy = "stop";
                break;
            }

            const result = reveal(board, choice, team);
            guesses.push(`${choice} ${COLOR_EMOJI[result.card.color]}`);
            const verdict = {
                correct: "one of theirs! ✅",
                opponent: `${TEAM_NAME[other(team)]}'s agent. ❌`,
                neutral: "an innocent bystander. ❌",
                assassin: "THE ASSASSIN! 💀",
            }[result.outcome];
            ctx.emit("codenames.reveal", {
                team, word: choice, color: result.card.color, outcome: result.outcome, guess: guesses.length,
                remaining: { red: remaining(board, "red"), blue: remaining(board, "blue") },
            }, { text: `👉 ${TEAM_EMOJI[team]} ${TEAM_NAME[team]} touches ${choice}: ${COLOR_EMOJI[result.card.color]} ${verdict}` });
            this.emitGrid();
            this.emitStatus([{ key: "turn", label: "Turn", value: `${TEAM_EMOJI[team]} ${TEAM_NAME[team]}` }, { key: "clue", label: "Clue", value: `${clue} ${number}` }]);

            if (result.outcome === "correct") correct++;
            if (result.winner) {
                this.endTurn(team, clue, number, intended, guesses, correct, result.outcome);
                return result;
            }
            if (result.outcome !== "correct") {
                endedBy = result.outcome;
                break;
            }
        }
        this.endTurn(team, clue, number, intended, guesses, correct, endedBy);
        return undefined;
    }

    private endTurn(team: Team, clue: string, number: string, intended: string[], guesses: string[], correct: number, endedBy: string): void {
        this.ctx.emit("codenames.turn", { team, clue, number, intended, guesses, correct, endedBy });
    }

    private finish(winner: Team, reason: string, last: GuessResult): GameOutcome {
        const { ctx, teams, board } = this;
        ctx.phase("reveal", "The key");
        this.emitGrid(true);

        const roles: GameOutcome["roles"] = {};
        for (const p of ctx.players) {
            const team = this.teamOf(p.id);
            roles[p.id] = { role: this.isSpymaster(p.id) ? "Spymaster" : "Operative", team };
            ctx.emit("player.revealed", { playerId: p.id, role: roles[p.id].role, team }, { text: `${TEAM_EMOJI[team]} ${p.name}: ${TEAM_NAME[team]} ${roles[p.id].role.toLowerCase()}` });
        }
        ctx.emit("codenames.result", {
            winner,
            ending: last.outcome === "assassin" ? "assassin" : "words",
            lastRevealedBy: last.card.revealedBy,
            remaining: { red: remaining(board, "red"), blue: remaining(board, "blue") },
            first: board.first,
        });
        const winners = teams.members[winner];
        ctx.emit("game.ended", { winningTeams: [winner], winners, reason }, { text: `🏆 ${TEAM_EMOJI[winner]} ${TEAM_NAME[winner]} wins! ${reason}.` });
        return { winningTeams: [winner], winners, reason, roles, tags: { firstTeam: board.first, words: ctx.config.words } };
    }
}

function findMoments(record: GameRecord): Moment[] {
    const moments: Moment[] = [];
    const result = record.events.find(e => e.type === "codenames.result");
    for (const e of record.events) {
        if (e.type === "codenames.reveal" && e.data.outcome === "assassin") {
            moments.push({ seq: e.seq, weight: 35, title: "Assassin!", detail: `${TEAM_NAME[e.data.team as Team]} touched ${e.data.word}` });
        }
        if (e.type === "codenames.turn" && e.data.correct >= 3) {
            moments.push({ seq: e.seq, weight: Math.min(25, 10 + 5 * (e.data.correct - 3)), title: "Big connection", detail: `"${e.data.clue}" found ${e.data.correct} words` });
        }
    }
    if (!result) return moments;
    const { winner, ending, lastRevealedBy, remaining: left } = result.data as { winner: Team; ending: string; lastRevealedBy: Team; remaining: Record<Team, number> };
    const loser = other(winner);
    if (ending === "words" && left[loser] === 1) moments.push({ seq: result.seq, weight: 15, title: "Photo finish", detail: `${TEAM_NAME[loser]} was one word away` });
    if (ending === "words" && lastRevealedBy === loser) moments.push({ seq: result.seq, weight: 20, title: "Handed the win", detail: `${TEAM_NAME[loser]} revealed ${TEAM_NAME[winner]}'s last agent` });

    // Comeback: the winner trailed by 3+ words at some point
    const trailed = record.events.some(e => e.type === "codenames.reveal" && e.data.remaining[winner] - e.data.remaining[loser] >= 3);
    if (trailed) moments.push({ seq: result.seq, weight: 20, title: "Comeback win", detail: `${TEAM_NAME[winner]} came back from 3+ words behind` });
    return moments;
}
