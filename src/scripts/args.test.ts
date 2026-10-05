import { describe, expect, it } from "vitest";
import { formatTokens, parseArgs, parseSeats } from "./args";

describe("CLI args", () => {
    it("parses flags, values and repeatable --set", () => {
        const { flags, config } = parseArgs(["--game", "onuw", "--plans", "--set", "deck=chaos", "--set", "customDeck=a=b", "--games", "3"]);
        expect(flags).toEqual({ game: "onuw", plans: true, games: "3" });
        expect(config).toEqual({ deck: "chaos", customDeck: "a=b" });
    });

    it("parses seats with optional mode and personality", () => {
        expect(parseSeats("anthropic, openai:stateful:comedic,human")).toEqual([
            { kind: "ai", provider: "anthropic", mode: "stateless", personality: undefined },
            { kind: "ai", provider: "openai", mode: "stateful", personality: "comedic" },
            { kind: "human" },
        ]);
        expect(() => parseSeats("anthropic,hal9000")).toThrow(/Unknown player/);
    });

    it("formats token counts", () => {
        expect(formatTokens(950)).toBe("950");
        expect(formatTokens(23_456)).toBe("23.5k");
    });
});
