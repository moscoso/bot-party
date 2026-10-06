import type { GameRecord, TokenUsage } from "../engine";

/** USD per million tokens */
export interface Price {
    input: number;
    /** Input read from a prompt cache (default: the input price) */
    cachedInput?: number;
    /** Input written to a prompt cache (default: the input price) */
    cacheWrite?: number;
    /** Output, including reasoning/thinking */
    output: number;
    /** First day (YYYY-MM-DD) this price applies, for announced price changes */
    from?: string;
}

/**
 * Standard-tier list prices for short prompts, copied from each provider's pricing page
 * (pricingUrl in src/agent/providers/catalog.ts) on 2026-10-05. Models not listed show tokens only;
 * `npm run check-models` warns when a configured model is missing. A list holds scheduled price changes.
 */
export const PRICES: Record<string, Price | Price[]> = {
    // Anthropic: Claude seats cache their prompts with the 5-minute TTL, so cacheWrite is the 5-minute rate
    "claude-fable-5-1": { input: 10, cachedInput: 0.25, cacheWrite: 12.5, output: 50 },
    "claude-fable-5": { input: 10, cachedInput: 1, cacheWrite: 12.5, output: 50 },
    "claude-opus-5-5": { input: 4, cachedInput: 0.2, cacheWrite: 5, output: 20 },
    "claude-opus-5": { input: 5, cachedInput: 0.5, cacheWrite: 6.25, output: 25 },
    "claude-sonnet-5-5": { input: 2, cachedInput: 0.2, cacheWrite: 2.5, output: 10 },
    "claude-sonnet-5": { input: 2, cachedInput: 0.2, cacheWrite: 2.5, output: 10 },
    "claude-sonnet-4-6": { input: 3, cachedInput: 0.3, cacheWrite: 3.75, output: 15 },
    "claude-haiku-4-5": { input: 1, cachedInput: 0.1, cacheWrite: 1.25, output: 5 },
    // OpenAI: caches repeated prompt prefixes automatically
    "gpt-6-astra": { input: 10, cachedInput: 1, cacheWrite: 12.5, output: 50 },
    "gpt-6.1-sol": { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
    "gpt-6-luna": { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
    // Google: paid tier (the free tier costs nothing); 3.6-3.8 Flash double on 2027-01-01
    ...Object.fromEntries(["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash"].map(model => [model, [
        { input: 0.75, cachedInput: 0.075, output: 3.75 },
        { from: "2027-01-01", input: 1.5, cachedInput: 0.15, output: 7.5 },
    ]])),
    "gemini-3.5-flash": { input: 1.5, cachedInput: 0.15, output: 9 },
    "gemini-3.5-flash-lite": { input: 0.3, cachedInput: 0.03, output: 2.5 },
    "gemini-3.1-flash-lite": { input: 0.25, cachedInput: 0.025, output: 1.5 },
    "gemini-3.1-pro-preview": { input: 2, cachedInput: 0.2, output: 12 },
    // Fake players in demo mode
    demo: { input: 0, output: 0 },
};

/** The price of a model on a given day (default: today) */
export function priceFor(model: string | undefined, at: string | Date = new Date()): Price | undefined {
    if (!model) return undefined;
    // Dated snapshots ("claude-x-20260101", "gpt-x-2026-01-01") cost the same as their model
    const entry = PRICES[model] ?? PRICES[model.replace(/-(\d{8}|\d{4}-\d{2}-\d{2})$/, "")];
    if (!entry) return undefined;
    const time = new Date(at);
    const day = (Number.isNaN(time.getTime()) ? new Date() : time).toISOString().slice(0, 10);
    const prices = Array.isArray(entry) ? entry : [entry];
    return prices.filter(p => !p.from || p.from <= day).at(-1) ?? prices[0];
}

/** USD for one player's tokens */
export function costOf(usage: TokenUsage, price: Price): number {
    const cached = usage.cachedInputTokens ?? 0;
    const written = usage.cacheWriteTokens ?? 0;
    const fresh = usage.inputTokens - cached - written;
    return (fresh * price.input + cached * (price.cachedInput ?? price.input) + written * (price.cacheWrite ?? price.input)
        + usage.outputTokens * price.output) / 1_000_000;
}

export interface CostEstimate {
    /** Estimated USD for models with known prices */
    usd: number;
    /** Models whose tokens weren't priced */
    unpriced: string[];
    tokens: number;
}

/** Cost of a game at the prices on the day it started */
export function estimateCost(record: Pick<GameRecord, "seats" | "usage"> & { startedAt?: string }): CostEstimate {
    let usd = 0;
    let tokens = 0;
    const unpriced = new Set<string>();
    for (const seat of record.seats) {
        const usage = record.usage.byPlayer[seat.id];
        if (!usage) continue;
        tokens += usage.inputTokens + usage.outputTokens;
        const price = priceFor(seat.model, record.startedAt);
        if (price) usd += costOf(usage, price);
        else if (usage.calls > 0) unpriced.add(seat.model ?? seat.provider ?? "unknown");
    }
    return { usd, unpriced: [...unpriced], tokens };
}
