import type { ConfigField, GameContext } from "./game";
import type { DecisionSpec } from "./decisions";
import type { PlayerId } from "./types";
import { isTone } from "./tones";

export type ReactionFrequency = "always" | "frequent" | "sometimes" | "rare" | "never";

const PROBABILITY: Record<ReactionFrequency, number> = {
    always: 1,
    frequent: 0.75,
    sometimes: 0.5,
    rare: 0.25,
    never: 0,
};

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
        help: "How often AI players react out loud to what others say. More reactions = livelier and pricier.",
    };
}

/** First emoji-ish grapheme of a string, so "😂 lol" becomes "😂" */
function firstEmoji(text: string): string {
    const match = text.match(/\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/u);
    return match?.[0] ?? "💬";
}

/**
 * Let some AI players react out loud to something another player said.
 * `focus` adds game-specific guidance per reactor (e.g. what a spy should listen for).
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
    const reactors = ctx.players
        .filter(p => p.kind === "ai" && !exclude.has(p.id))
        .filter(() => ctx.rng.chance(probability));
    if (reactors.length === 0) return;

    const author = ctx.name(options.authorId);
    const requests: Array<[PlayerId, DecisionSpec]> = reactors.map(p => [p.id, {
        kind: "core.react",
        tone: true,
        title: "React",
        prompt: `${author} just said this ${options.what}: "${options.content}"\n\n` +
            `React like a player at the table: one short, punchy line everyone hears (funny, suspicious, impressed, skeptical...).` +
            (options.focus ? `\n${options.focus(p.id)}` : ""),
        fields: [
            { name: "EMOJI", type: "text", label: "Emoji", hint: "one emoji with a facial expression" },
            { name: "REACTION", type: "text", label: "Reaction", hint: "your reaction out loud", maxWords: 15 },
        ],
    }]);

    const results = await ctx.decideAll(requests);
    for (const [playerId, values] of results) {
        const emoji = firstEmoji(values.EMOJI);
        ctx.emit("player.reacted", { playerId, emoji, text: values.REACTION, to: options.authorId, ...(isTone(values.TONE) ? { tone: values.TONE } : {}) }, {
            text: `  ${emoji} ${ctx.name(playerId)}: "${values.REACTION}"`,
        });
    }
}
