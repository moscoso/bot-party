import { describe, expect, it } from "vitest";
import { anthropicRequest, effortFromEnv } from "./anthropic.provider";
import type { ChatMessage } from "./types";

describe("Anthropic requests", () => {
    const history: ChatMessage[] = [
        { role: "system", content: "You are playing One Night Ultimate Werewolf. You were dealt the Seer." },
        { role: "user", content: "== Night - Seer ==\nLook at one player's card or two center cards." },
        { role: "assistant", content: "PLAN: Check the quietest player.\nLOOK: GPT" },
        { role: "user", content: "Since your last turn:\n- Gemini: \"I'm a villager.\"\n\n== Day - round 1 ==" },
    ];

    it("caches the system prompt and the growing conversation", () => {
        const request = anthropicRequest("claude-opus-5-5", history);
        expect(request.cache_control).toEqual({ type: "ephemeral" });
        expect(request.system).toEqual([{ type: "text", text: history[0].content, cache_control: { type: "ephemeral" } }]);
        expect(request.messages).toEqual(history.slice(1));
        expect(request).not.toHaveProperty("output_config");
    });

    it("keeps earlier turns byte-identical, so the next turn reads them from the cache", () => {
        const first = anthropicRequest("claude-opus-5-5", history.slice(0, 2));
        const next = anthropicRequest("claude-opus-5-5", history);
        expect(JSON.stringify(next.system)).toBe(JSON.stringify(first.system));
        expect(JSON.stringify(next.messages.slice(0, first.messages.length))).toBe(JSON.stringify(first.messages));
    });

    it("sends effort only when ANTHROPIC_EFFORT is set, and rejects unknown levels", () => {
        expect(anthropicRequest("claude-opus-5-5", history, "low").output_config).toEqual({ effort: "low" });
        expect(effortFromEnv("")).toBeUndefined();
        expect(effortFromEnv("high")).toBe("high");
        expect(() => effortFromEnv("turbo")).toThrow(/ANTHROPIC_EFFORT/);
    });
});
