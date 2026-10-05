import { isProviderType } from "../agent/providers";
import type { SeatConfig } from "../engine";

/** Parse `--key value`, `--flag`, and repeatable `--set key=value` */
export function parseArgs(argv: string[]): { flags: Record<string, string | true>; config: Record<string, string> } {
    const flags: Record<string, string | true> = {};
    const config: Record<string, string> = {};
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (!arg.startsWith("--")) continue;
        const key = arg.slice(2);
        const next = argv[i + 1];
        const value = next !== undefined && !next.startsWith("--") ? (i++, next) : true;
        if (key === "set" && typeof value === "string") {
            const [k, ...rest] = value.split("=");
            config[k] = rest.join("=");
        } else {
            flags[key] = value;
        }
    }
    return { flags, config };
}

/** "anthropic,openai:stateful:comedic,human" → seats */
export function parseSeats(spec: string): SeatConfig[] {
    return spec.split(",").map(s => s.trim()).filter(Boolean).map(part => {
        if (part === "human") return { kind: "human" as const };
        const [provider, mode, personality] = part.split(":");
        if (!isProviderType(provider)) throw new Error(`Unknown player "${part}" - use anthropic, openai, google or human`);
        return { kind: "ai" as const, provider, mode: mode === "stateful" ? "stateful" as const : "stateless" as const, personality: personality || undefined };
    });
}

export function formatTokens(n: number): string {
    return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}
