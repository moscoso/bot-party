import { describe, expect, it } from "vitest";
import { anthropicUsage } from "./anthropic.provider";
import { geminiUsage } from "./google.provider";
import { openaiUsage } from "./openai.provider";

// Each API reports tokens differently; the adapters must agree on what inputTokens and outputTokens mean
describe("provider usage mapping", () => {
    it("OpenAI: cache reads and writes are already inside input_tokens, reasoning inside output_tokens", () => {
        // Real usage from gpt-6-luna, second call with the same 2.2k-token prefix
        const usage = openaiUsage({
            input_tokens: 2263, input_tokens_details: { cache_write_tokens: 0, cached_tokens: 2260 },
            output_tokens: 238, output_tokens_details: { reasoning_tokens: 211 }, total_tokens: 2501,
        });
        expect(usage).toEqual({ inputTokens: 2263, outputTokens: 238, cachedInputTokens: 2260, cacheWriteTokens: 0 });
    });

    it("Anthropic: cache reads and writes are outside input_tokens", () => {
        const usage = anthropicUsage({ input_tokens: 100, output_tokens: 300, cache_read_input_tokens: 5000, cache_creation_input_tokens: 200 });
        expect(usage).toEqual({ inputTokens: 5300, outputTokens: 300, cachedInputTokens: 5000, cacheWriteTokens: 200 });
        expect(anthropicUsage({ input_tokens: 100, output_tokens: 300, cache_read_input_tokens: null })).toMatchObject({ inputTokens: 100, cachedInputTokens: 0 });
    });

    it("Gemini: thinking is billed as output even though it's reported separately", () => {
        // totalTokenCount = prompt + candidates + toolUse + thoughts
        const usage = geminiUsage({ prompt: 1000, cached: 600, reply: 80, thoughts: 420, total: 1500 });
        expect(usage).toEqual({ inputTokens: 1000, outputTokens: 500, cachedInputTokens: 600 });
    });

    it("Gemini: never counts thoughts twice when the reply count already includes them", () => {
        expect(geminiUsage({ prompt: 1000, reply: 500, thoughts: 420, total: 1500 }).outputTokens).toBe(500);
        // Without a total there's nothing to check against: reply + thoughts
        expect(geminiUsage({ prompt: 1000, reply: 80, thoughts: 420 }).outputTokens).toBe(500);
    });
});
