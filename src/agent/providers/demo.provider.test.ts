import { describe, expect, it } from "vitest";
import { GameSession } from "../../engine";
import { createCodenames } from "../../games/codenames";
import { createOnuw } from "../../games/onuw";
import { LocationStore, createSpyfall } from "../../games/spyfall";
import { DemoProvider } from "./demo.provider";

describe("DemoProvider", () => {
    it.each([
        ["spyfall", createSpyfall(new LocationStore()), { rounds: 6, reactionFrequency: "always" }],
        ["onuw", createOnuw(), { deck: "chaos", dayRounds: 2, reactionFrequency: "always" }],
        ["codenames", createCodenames(), { reactionFrequency: "always" }],
    ])("plays a whole %s game with valid moves only", async (_name, game, config) => {
        const session = new GameSession({
            game,
            seats: [{ kind: "ai", provider: "anthropic" }, { kind: "ai", provider: "openai" }, { kind: "ai", provider: "google" }, { kind: "ai", provider: "openai" }],
            config,
            createProvider: seat => new DemoProvider(seat.provider, 0),
        });
        const record = await session.run();
        expect(record).toBeDefined();
        expect(session.events.filter(e => e.type === "decision.resolved" && e.data.source === "fallback")).toEqual([]);
    });
});
