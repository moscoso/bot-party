import type { ConfigField, GameContext } from "./game";
import type { DecisionSpec } from "./decisions";
import type { PlayerId } from "./types";
import { spokenWith } from "./tones";

export type ReactionFrequency = "always" | "frequent" | "sometimes" | "rare" | "never";

const PROBABILITY: Record<ReactionFrequency, number> = {
    always: 1,
    frequent: 0.75,
    sometimes: 0.5,
    rare: 0.25,
    never: 0,
};

/**
 * At most this many players react to any one line, so reactions punctuate the game instead of drowning it.
 * (Unlimited, a big table spent more on reactions than on the game: 56% of a test game's AI cost.)
 */
export const MAX_REACTORS = 2;

export function reactionFrequencyField(defaultValue: ReactionFrequency = "sometimes"): ConfigField {
    return {
        key: "reactionFrequency",
        label: "AI reactions",
        type: "select",
        default: defaultValue,
        options: [
            { value: "always", label: "Always" },
            { value: "frequent", label: "Frequent (75%)" },
            { value: "sometimes", label: "Sometimes (50%)" },
            { value: "rare", label: "Rare (25%)" },
            { value: "never", label: "Never" },
        ],
        help: `How often AI players react out loud to what others say (at most ${MAX_REACTORS} per line). More reactions = livelier and pricier.`,
    };
}

/** First emoji-ish grapheme of a string, so "😂 lol" becomes "😂" */
function firstEmoji(text: string): string {
    const match = text.match(/\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/u);
    return match?.[0] ?? "💬";
}

/** Whether a line names this player ("Claude-1", but not "Claude-12") */
function mentions(content: string, name: string): boolean {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^\\w-])${escaped}(?![\\w-])`, "i").test(content);
}

/**
 * Let a few AI players react out loud to something another player said: whoever it names first (they have
 * the most at stake), then others at random, each with the table's reaction chance, up to MAX_REACTORS.
 * A reactor can also stay quiet. `focus` adds game-specific guidance per reactor (e.g. what a spy should listen for).
 */
export async function collectReactions(
    ctx: GameContext<unknown>,
    options: {
        authorId: PlayerId;
        content: string;
        what: string;
        frequency: ReactionFrequency;
        exclude?: PlayerId[];
        focus?: (playerId: PlayerId) => string;
    },
): Promise<void> {
    const probability = PROBABILITY[options.frequency];
    if (probability === 0) return;

    const exclude = new Set([options.authorId, ...(options.exclude ?? [])]);
    const candidates = ctx.players.filter(p => p.kind === "ai" && !exclude.has(p.id));
    const named = candidates.filter(p => mentions(options.content, p.name));
    const others = ctx.rng.shuffle(candidates.filter(p => !named.includes(p)));
    const reactors = [...named, ...others].filter(() => ctx.rng.chance(probability)).slice(0, MAX_REACTORS);
    if (reactors.length === 0) return;

    const author = ctx.name(options.authorId);
    const requests: Array<[PlayerId, DecisionSpec]> = reactors.map(p => [p.id, {
        kind: "core.react",
        tone: true,
        minorThought: true,
        title: "React",
        prompt: `${author} just said this ${options.what}: "${options.content}"\n\n` +
            `React out loud like a player at the table: a gut reaction in a few words (a gasp, a laugh, a jab, an "oh, come ON"), ` +
            `not a new argument or a demand for answers. If it doesn't get a reaction out of you, stay quiet.` +
            (options.focus ? `\n${options.focus(p.id)}` : ""),
        fields: [
            { name: "EMOJI", type: "text", label: "Emoji", hint: "one emoji with a facial expression" },
            { name: "REACTION", type: "text", label: "Reaction", hint: "your reaction out loud", maxWords: 8, optional: true },
        ],
    }]);

    const results = await ctx.decideAll(requests);
    for (const [playerId, values] of results) {
        if (!values.REACTION) continue;
        const emoji = firstEmoji(values.EMOJI);
        ctx.emit("player.reacted", { playerId, emoji, text: values.REACTION, to: options.authorId, ...spokenWith(values) }, {
            text: `  ${emoji} ${ctx.name(playerId)}: "${values.REACTION}"`,
        });
    }
}
