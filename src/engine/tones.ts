import type { FieldSpec } from "./decisions";

/**
 * How a spoken line is delivered. The vocabulary is MetaHuman Animator's mood list (UE 5.6+),
 * so a 3D renderer can map it straight onto a facial mood; the 2D board shows it as an expression.
 */
export const TONES = [
    "neutral", "happy", "confident", "excited", "playful", "sad", "bored", "fear", "confused", "disgust", "anger", "surprise",
] as const;

export type Tone = typeof TONES[number];

/** MetaHuman Animator mood (and sub-mood) for each tone, for the offline audio solve */
export const METAHUMAN_MOOD: Record<Tone, { mood: string; variant?: string }> = {
    neutral: { mood: "Neutral" },
    happy: { mood: "Happy" },
    confident: { mood: "Happy", variant: "Confident" },
    excited: { mood: "Happy", variant: "Excited" },
    playful: { mood: "Happy", variant: "Playful" },
    sad: { mood: "Sad" },
    bored: { mood: "Sad", variant: "Bored" },
    fear: { mood: "Fear" },
    confused: { mood: "Fear", variant: "Confused" },
    disgust: { mood: "Disgust" },
    anger: { mood: "Anger" },
    surprise: { mood: "Surprise" },
};

/** Expression used by the 2D board */
export const TONE_EMOJI: Record<Tone, string> = {
    neutral: "🙂", happy: "😊", confident: "😏", excited: "🤩", playful: "😜", sad: "😢",
    bored: "😒", fear: "😨", confused: "😕", disgust: "🤢", anger: "😠", surprise: "😲",
};

const ALIASES: Partial<Record<Tone, string[]>> = {
    neutral: ["calm", "flat", "even", "matter-of-fact", "deadpan"],
    happy: ["cheerful", "warm", "friendly", "glad"],
    confident: ["smug", "proud", "assertive", "certain", "cocky"],
    excited: ["enthusiastic", "eager", "thrilled", "hyped"],
    playful: ["teasing", "joking", "sarcastic", "mischievous", "cheeky", "sly"],
    sad: ["disappointed", "hurt", "glum"],
    bored: ["indifferent", "unimpressed", "dismissive"],
    fear: ["nervous", "scared", "anxious", "worried", "afraid"],
    confused: ["puzzled", "unsure", "uncertain", "skeptical"],
    disgust: ["disgusted", "repulsed", "appalled"],
    anger: ["angry", "furious", "annoyed", "frustrated", "indignant", "defensive"],
    surprise: ["surprised", "shocked", "astonished", "amazed"],
};

/** The TONE field the engine adds to spoken decisions. Unknown answers fall back to neutral, never a retry. */
export const TONE_FIELD: FieldSpec = {
    name: "TONE",
    type: "choice",
    label: "Tone of voice",
    options: TONES.map(value => ({ value, aliases: ALIASES[value] })),
    default: "neutral",
};

export function isTone(value: unknown): value is Tone {
    return typeof value === "string" && (TONES as readonly string[]).includes(value);
}
