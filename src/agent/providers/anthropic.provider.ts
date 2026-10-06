import Anthropic from "@anthropic-ai/sdk";
import dotenv from "dotenv";
import { AIProvider, ChatMessage, ProviderReply, ProviderType, ProviderUsage } from "./types";
import { getAPIKey, wrapProviderCall } from "./validation";
import { PROVIDER_CATALOG, resolveModel } from "./catalog";

dotenv.config();

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = typeof EFFORTS[number];

/** ANTHROPIC_EFFORT, if set. Unset keeps the model's default (medium on Opus 5.5, which Anthropic measures above Opus 5 at high). */
export function effortFromEnv(value = process.env.ANTHROPIC_EFFORT): Effort | undefined {
    if (!value) return undefined;
    if (!(EFFORTS as readonly string[]).includes(value)) throw new Error(`ANTHROPIC_EFFORT must be one of ${EFFORTS.join(", ")} (got "${value}")`);
    return value as Effort;
}

/**
 * One turn of a conversation that resends its history (Claude has no server-side history).
 * Prompt caching makes the resend cheap: the system prompt - a seat's rules and secrets, fixed for the whole
 * game - gets its own cache breakpoint, and top-level automatic caching keeps a second one at the end of the
 * conversation. Each turn then reads everything sent before at a fraction of the input price (5% on Opus 5.5)
 * and writes only the new turn (at 125%). History is append-only, so the prefix stays byte-identical between turns.
 */
export function anthropicRequest(model: string, messages: ChatMessage[], effort?: Effort): Anthropic.Beta.Messages.MessageCreateParamsNonStreaming {
    const system = messages.find(m => m.role === "system")?.content;
    return {
        model,
        // Current models always think; leave headroom so thinking doesn't truncate the reply
        max_tokens: 16000,
        // Server-side fallbacks re-run the request on another model if a safety classifier declines it
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        cache_control: { type: "ephemeral" },
        ...(system ? { system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] } : {}),
        ...(effort ? { output_config: { effort } } : {}),
        messages: messages
            .filter(m => m.role !== "system")
            .map(m => ({ role: m.role as "user" | "assistant", content: m.content })),
    };
}

/** Anthropic reports cache reads and writes outside input_tokens; thinking is already in output_tokens */
export function anthropicUsage(usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
}): ProviderUsage {
    const cachedInputTokens = usage.cache_read_input_tokens ?? 0;
    const cacheWriteTokens = usage.cache_creation_input_tokens ?? 0;
    return {
        inputTokens: usage.input_tokens + cachedInputTokens + cacheWriteTokens,
        outputTokens: usage.output_tokens,
        cachedInputTokens,
        cacheWriteTokens,
    };
}

export class AnthropicProvider implements AIProvider {
    readonly type: ProviderType = "anthropic";
    readonly displayName = PROVIDER_CATALOG.anthropic.displayName;
    readonly supportsStateful = PROVIDER_CATALOG.anthropic.supportsStateful;
    readonly model: string;

    private client: Anthropic;
    private readonly effort?: Effort;

    constructor(model?: string) {
        const apiKey = getAPIKey("anthropic");
        this.client = new Anthropic({ apiKey });
        this.model = resolveModel("anthropic", model);
        this.effort = effortFromEnv();
    }

    async init(_systemPrompt: string): Promise<void> {
        // No-op for Anthropic - stateful mode not supported
        // System prompt is passed with each chat() call
    }

    async chat(messages: ChatMessage[]): Promise<ProviderReply> {
        return wrapProviderCall("anthropic", "chat completion", async () => {
            const response = await this.client.beta.messages.create(anthropicRequest(this.model, messages, this.effort));
            const usage = anthropicUsage(response.usage);

            if (response.stop_reason === "refusal") {
                const category = response.stop_details?.category;
                return { text: `(declined to respond${category ? `: ${category}` : ""})`, usage };
            }

            const text = response.content
                .filter(block => block.type === "text")
                .map(block => block.text)
                .join("")
                .trim();
            return { text: text || "(no response)", usage };
        });
    }

    async chatStateful(_userContent: string): Promise<ProviderReply> {
        throw new Error("Stateful mode is not supported by Anthropic provider. Use chat() instead.");
    }

    async cleanup(): Promise<void> {
        // No-op for Anthropic - no resources to clean up
    }
}
