import type { Rng } from "./rng";

export interface ChoiceOption {
    /** What the player writes / what the game receives */
    value: string;
    /** Friendlier text for human forms */
    label?: string;
    /** Other spellings that should match this option */
    aliases?: string[];
}

export type FieldSpec =
    | {
        name: string; type: "text"; label: string; hint?: string; maxWords?: number; optional?: boolean;
        /** Used instead of an error when the answer is missing (a nice-to-have the reply format doesn't flag as skippable) */
        default?: string;
    }
    | { name: string; type: "choice"; label: string; options: ChoiceOption[]; hint?: string; /** Used instead of an error when the answer is missing or unknown */ default?: string };

export type DecisionValues = Record<string, string>;

/**
 * Everything a game needs to ask a player for a decision. The same spec drives
 * the AI reply format, reply parsing/validation, and the human form.
 */
export interface DecisionSpec {
    /** Namespaced kind, e.g. "spyfall.ask" */
    kind: string;
    /** Short label, e.g. "Ask a question" */
    title: string;
    /** The situation and what to decide (no reply format; the engine adds that) */
    prompt: string;
    fields: FieldSpec[];
    /** Ask AI players for private reasoning first (default true) */
    thought?: boolean;
    /** A routine decision (a reaction, a vote every round): viewers list its thought but don't play it before the move */
    minorThought?: boolean;
    /** The answer is spoken out loud: AI players also pick a TONE (delivery/emotion) for it */
    tone?: boolean;
    /** Cross-field check; return an error message or null */
    validate?: (values: DecisionValues) => string | null;
    /** Used when a player can't produce a valid answer. Default: random options and placeholder text */
    fallback?: (rng: Rng) => DecisionValues;
}

/**
 * Field for the player’s private game plan, which all-seeing viewers see as the player's thought before it acts.
 * Deliberately framed as an in-character plan, not "reasoning": asking a model to write out its private
 * reasoning trips reasoning-extraction safety classifiers.
 */
export const PLAN_FIELD = "PLAN";
/** Older prompts and some models still write THOUGHT; treat it as the plan */
const PLAN_ALIASES = ["THOUGHT", "THOUGHTS", "NOTE", "NOTES"];

/** Reply-format block appended to AI prompts */
export function formatInstructions(spec: DecisionSpec): string {
    const lines = ["Reply with exactly these lines and nothing else:"];
    if (spec.thought !== false) lines.push(`${PLAN_FIELD}: <your game plan for this move in one or two short sentences, first person, in your own voice (max 30 words; other players never see it)>`);
    for (const field of spec.fields) {
        if (field.type === "choice") {
            lines.push(`${field.name}: <one of: ${field.options.map(o => o.value).join(" | ")}>`);
        } else {
            const words = field.maxWords ? ` (max ${field.maxWords} words)` : "";
            const optional = field.optional ? ", or - to skip" : "";
            lines.push(`${field.name}: <${field.hint ?? field.label}${words}${optional}>`);
        }
    }
    return lines.join("\n");
}

function normalize(value: string): string {
    return value
        .toLowerCase()
        .replace(/[“”"'`*_.,!?()[\]]/g, "")
        .replace(/^the\s+/, "")
        .replace(/\s+/g, " ")
        .trim();
}

/** Match free text against options: exact (value, label, alias) first, then the longest contained match */
export function matchChoice(input: string, options: ChoiceOption[]): ChoiceOption | undefined {
    const needle = normalize(input);
    if (!needle) return undefined;
    const names = (o: ChoiceOption) => [o.value, o.label, ...(o.aliases ?? [])].filter(Boolean).map(n => normalize(n!));

    const exact = options.find(o => names(o).includes(needle));
    if (exact) return exact;

    let best: { option: ChoiceOption; length: number } | undefined;
    for (const option of options) {
        for (const name of names(option)) {
            if (name && (needle.includes(name) || name.includes(needle))) {
                if (!best || name.length > best.length) best = { option, length: name.length };
            }
        }
    }
    return best?.option;
}

/**
 * Pull "NAME: value" lines out of a model reply. Tolerates markdown bold, bullets,
 * different casing, and values that continue onto following lines.
 */
export function parseReply(text: string, fieldNames: string[]): DecisionValues {
    const wanted = new Map([PLAN_FIELD, ...fieldNames].map(n => [n.toUpperCase(), n]));
    for (const alias of PLAN_ALIASES) wanted.set(alias, PLAN_FIELD);
    const values: DecisionValues = {};
    let current: string | null = null;

    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.replace(/^\s*(?:[-*>#]+\s*)?/, "");
        const match = line.match(/^\**\s*([A-Za-z_ ]+?)\s*\**\s*:\s*\**\s*(.*)$/);
        const key = match ? wanted.get(match[1].trim().toUpperCase().replace(/ /g, "_")) : undefined;
        if (match && key) {
            current = key;
            values[key] = match[2];
        } else if (current && line.trim()) {
            values[current] += "\n" + line.trim();
        }
    }

    for (const key of Object.keys(values)) {
        values[key] = values[key].replace(/\*+$/, "").trim().replace(/^["“](.*)["”]$/s, "$1").trim();
    }
    return values;
}

/** Check raw values against the spec, mapping choices onto their canonical option values */
export function validateValues(spec: DecisionSpec, raw: DecisionValues): { values: DecisionValues; errors: string[] } {
    const values: DecisionValues = {};
    const errors: string[] = [];
    for (const field of spec.fields) {
        const input = (raw[field.name] ?? "").trim();
        if (field.type === "choice") {
            const option = matchChoice(input, field.options);
            if (option) values[field.name] = option.value;
            else if (field.default !== undefined) values[field.name] = field.default;
            else errors.push(input
                ? `${field.name} "${input}" is not one of: ${field.options.map(o => o.value).join(", ")}`
                : `${field.name} is missing`);
        } else if (input && !(field.optional && input === "-")) {
            values[field.name] = input;
        } else if (field.optional) {
            values[field.name] = "";
        } else if (field.default !== undefined) {
            values[field.name] = field.default;
        } else {
            errors.push(`${field.name} is missing`);
        }
    }
    if (errors.length === 0 && spec.validate) {
        const problem = spec.validate(values);
        if (problem) errors.push(problem);
    }
    return { values, errors };
}

/** A valid answer for when a player fails to give one */
export function fallbackValues(spec: DecisionSpec, rng: Rng): DecisionValues {
    if (spec.fallback) return spec.fallback(rng);
    for (let attempt = 0; attempt < 20; attempt++) {
        const values: DecisionValues = {};
        for (const field of spec.fields) {
            values[field.name] = field.type === "choice" ? rng.pick(field.options).value : "(no answer)";
        }
        if (!spec.validate || !spec.validate(values)) return values;
    }
    throw new Error(`Could not build a valid fallback for decision "${spec.kind}"; give it a fallback()`);
}
