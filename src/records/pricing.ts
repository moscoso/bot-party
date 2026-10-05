import type { GameRecord } from "../engine";

/**
 * List prices in USD per million tokens (input, output), as published October 2026.
 * Models not listed here show token counts only. Update this table when prices change.
 */
export const PRICES: Record<string, { input: number; output: number }> = {
    "claude-fable-5-1": { input: 10, output: 50 },
    "claude-opus-5-5": { input: 4, output: 20 },
    "claude-opus-5": { input: 5, output: 25 },
    "claude-sonnet-5": { input: 2, output: 10 },
    "claude-sonnet-4-6": { input: 3, output: 15 },
    "claude-haiku-4-5": { input: 1, output: 5 },
    "gpt-6-astra": { input: 10, output: 50 },
    "gpt-6.1-sol": { input: 2, output: 10 },
    "gpt-6-luna": { input: 0.1, output: 0.5 },
};

export function priceFor(model: string | undefined) {
    if (!model) return undefined;
    return PRICES[model] ?? PRICES[model.replace(/-\d{8}$/, "")];
}

export interface CostEstimate {
    /** Estimated USD for models with known prices */
    usd: number;
    /** Models whose tokens weren't priced */
    unpriced: string[];
    tokens: number;
}

export function estimateCost(record: Pick<GameRecord, "seats" | "usage">): CostEstimate {
    let usd = 0;
    let tokens = 0;
    const unpriced = new Set<string>();
    for (const seat of record.seats) {
        const usage = record.usage.byPlayer[seat.id];
        if (!usage) continue;
        tokens += usage.inputTokens + usage.outputTokens;
        const price = priceFor(seat.model);
        if (price) usd += (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
        else if (usage.calls > 0) unpriced.add(seat.model ?? seat.provider ?? "unknown");
    }
    return { usd, unpriced: [...unpriced], tokens };
}
