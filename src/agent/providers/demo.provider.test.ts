import { describe, expect, it } from "vitest";
import { GameSession } from "../../engine";
import { createCodenames } from "../../games/codenames";
import { createOnuw } from "../../games/onuw";
import { createSecretHitler } from "../../games/secret-hitler";
import { LocationStore, createSpyfall } from "../../games/spyfall";
import { DemoProvider } from "./demo.provider";

describe("DemoProvider", () => {
    it.each([
        ["spyfall", createSpyfall(new LocationStore()), { rounds: 6, reactionFrequency: "always" }, 4],
        ["onuw", createOnuw(), { deck: "chaos", dayRounds: 2, reactionFrequency: "always" }, 4],
        ["codenames", createCodenames(), { reactionFrequency: "always" }, 4],
        ["secret-hitler", createSecretHitler(), { reactionFrequency: "always" }, 5],
    ])("plays a whole %s game with valid moves only", async (_name, game, config, players) => {
        const session = new GameSession({
            game,
            seats: Array.from({ length: players }, (_, i) => ({ kind: "ai" as const, provider: (["anthropic", "openai", "google", "openai"] as const)[i % 4] })),
            config,
            createProvider: seat => new DemoProvider(seat.provider, 0),
        });
        const record = await session.run();
        expect(record).toBeDefined();
        expect(session.events.filter(e => e.type === "decision.resolved" && e.data.source === "fallback")).toEqual([]);
    });
});
