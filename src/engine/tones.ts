import type { FieldSpec } from "./decisions";

/**
 * How a spoken line is delivered. The vocabulary is MetaHuman Animator's mood list (UE 5.6+),
 * so a 3D renderer can map it straight onto a facial mood; the 2D board shows it as an expression.
 */
export const TONES = [
    "neutral", "happy", "confident", "excited", "playful", "sad", "bored", "fear", "confused", "disgust", "anger", "surprise",
] as const;

export type Tone = typeof TONES[number];

/**
 * The MetaHuman audio-driven animation mood for each tone: the entry name in Unreal's EAudioDrivenAnimationMood
 * (checked against UE 5.8), one mood per tone. Used for the offline audio solve and the real-time audio Live Link.
 */
export const METAHUMAN_MOOD: Record<Tone, string> = {
    neutral: "Neutral",
    happy: "Happiness",
    confident: "Confidence",
    excited: "Excitement",
    playful: "Playfulness",
    sad: "Sadness",
    bored: "Boredom",
    fear: "Fear",
    confused: "Confusion",
    disgust: "Disgust",
    anger: "Anger",
    surprise: "Surprise",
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

/**
 * The DELIVERY field the engine adds after TONE: a short actor's note ("mock outrage", "low and conspiratorial")
 * that a voice which takes direction (Qwen3-TTS) performs. TONE stays the coarse mood for faces and MetaHumans.
 * A missing note is fine, never a retry.
 */
export const DELIVERY_FIELD: FieldSpec = {
    name: "DELIVERY",
    type: "text",
    label: "Delivery",
    hint: "an actor's note for how you say it, a few words",
    maxWords: 8,
    default: "",
};

/** A delivery note as the voice should get it: one short line, no quotes, nothing for "-" or "none" */
export function cleanDelivery(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    const note = value.replace(/\s+/g, " ").trim().replace(/^["'“”(\[]+|["'“”)\].]+$/g, "").trim();
    if (!note || /^(-+|none|n\/a|neutral)$/i.test(note)) return undefined;
    return note.split(" ").slice(0, 12).join(" ").slice(0, 80);
}

/** A spoken decision's delivery, ready to spread into its event: { tone?, delivery? } */
export function spokenWith(values: { TONE?: string; DELIVERY?: string }): { tone?: Tone; delivery?: string } {
    const delivery = cleanDelivery(values.DELIVERY);
    return { ...(isTone(values.TONE) ? { tone: values.TONE } : {}), ...(delivery ? { delivery } : {}) };
}

export function isTone(value: unknown): value is Tone {
    return typeof value === "string" && (TONES as readonly string[]).includes(value);
}
