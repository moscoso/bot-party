import type { ProviderType } from "../agent/providers/types";

/** A one-click table: who sits down and how lively it is. Works with any game that fits the player count. */
export interface TablePreset {
    id: string;
    name: string;
    description: string;
    /** Provider "any" means: rotate through whichever providers have API keys */
    seats: Array<{ provider: ProviderType | "any"; personality?: string }>;
    /** Config overrides applied when the game has these fields */
    config?: Record<string, unknown>;
}

export const TABLE_PRESETS: TablePreset[] = [
    {
        id: "showdown",
        name: "Model showdown",
        description: "One seat per provider, no personalities - pure model vs model.",
        seats: [{ provider: "anthropic" }, { provider: "openai" }, { provider: "google" }],
    },
    {
        id: "chaos",
        name: "Chaos table",
        description: "Comedians, paranoiacs and hotheads with constant reactions.",
        seats: [
            { provider: "any", personality: "comedic" }, { provider: "any", personality: "paranoid" },
            { provider: "any", personality: "aggressive" }, { provider: "any", personality: "comedic" },
            { provider: "any", personality: "social" },
        ],
        config: { reactionFrequency: "frequent" },
    },
    {
        id: "detectives",
        name: "Detective duel",
        description: "Logical minds and quiet observers, few distractions.",
        seats: [
            { provider: "any", personality: "analytical" }, { provider: "any", personality: "analytical" },
            { provider: "any", personality: "quiet" }, { provider: "any", personality: "quiet" },
        ],
        config: { reactionFrequency: "rare" },
    },
    {
        id: "full-house",
        name: "Full house",
        description: "Eight players, every personality at the table.",
        seats: ["neutral", "aggressive", "quiet", "paranoid", "comedic", "analytical", "social", "neutral"]
            .map(personality => ({ provider: "any" as const, personality })),
        config: { reactionFrequency: "sometimes" },
    },
];
