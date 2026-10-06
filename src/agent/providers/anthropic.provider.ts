import Anthropic from "@anthropic-ai/sdk";
import dotenv from "dotenv";
import { AIProvider, ChatMessage, ProviderReply, ProviderType, ProviderUsage } from "./types";
import { getAPIKey, wrapProviderCall } from "./validation";
import { PROVIDER_CATALOG, resolveModel } from "./catalog";

dotenv.config();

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

    constructor(model?: string) {
        const apiKey = getAPIKey("anthropic");
        this.client = new Anthropic({ apiKey });
        this.model = resolveModel("anthropic", model);
    }

    async init(_systemPrompt: string): Promise<void> {
        // No-op for Anthropic - stateful mode not supported
        // System prompt is passed with each chat() call
    }

    async chat(messages: ChatMessage[]): Promise<ProviderReply> {
        return wrapProviderCall("anthropic", "chat completion", async () => {
            // Anthropic requires system message to be separate
            const systemMessage = messages.find(m => m.role === "system");
            const nonSystemMessages = messages.filter(m => m.role !== "system");

            // Current models think by default; leave headroom so thinking doesn't truncate the reply.
            // Server-side fallbacks re-run the request on another model if a safety classifier declines it.
            const response = await this.client.beta.messages.create({
                model: this.model,
                max_tokens: 16000,
                betas: ["server-side-fallback-2026-07-01"],
                fallbacks: "default",
                system: systemMessage?.content || "",
                messages: nonSystemMessages.map(m => ({
                    role: m.role as "user" | "assistant",
                    content: m.content,
                })),
            });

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
