import OpenAI from "openai";
import dotenv from "dotenv";
import { AIProvider, ChatMessage, ProviderReply, ProviderType, ProviderUsage } from "./types";
import { getAPIKey, wrapProviderCall } from "./validation";
import { PROVIDER_CATALOG, resolveModel } from "./catalog";

dotenv.config();

/** OpenAI counts cache reads and writes inside input_tokens, and reasoning inside output_tokens */
export function openaiUsage(usage: OpenAI.Responses.ResponseUsage | undefined): ProviderUsage | undefined {
    return usage ? {
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        cachedInputTokens: usage.input_tokens_details?.cached_tokens ?? 0,
        cacheWriteTokens: usage.input_tokens_details?.cache_write_tokens ?? 0,
    } : undefined;
}

export class OpenAIProvider implements AIProvider {
    readonly type: ProviderType = "openai";
    readonly displayName = PROVIDER_CATALOG.openai.displayName;
    readonly supportsStateful = PROVIDER_CATALOG.openai.supportsStateful;
    readonly model: string;

    private client: OpenAI;

    // Stateful mode state (Responses API + Conversations API)
    private systemPrompt?: string;
    private conversationId?: string;

    constructor(model?: string) {
        const apiKey = getAPIKey("openai");
        this.client = new OpenAI({ apiKey });
        this.model = resolveModel("openai", model);
    }

    async init(systemPrompt: string): Promise<void> {
        return wrapProviderCall("openai", "conversation initialization", async () => {
            // Conversation history is stored server-side; instructions are sent with each response
            const conversation = await this.client.conversations.create();
            this.conversationId = conversation.id;
            this.systemPrompt = systemPrompt;
        });
    }

    async chat(messages: ChatMessage[]): Promise<ProviderReply> {
        return wrapProviderCall("openai", "chat completion", async () => {
            const response = await this.client.responses.create({
                model: this.model,
                store: false,
                input: messages.map(m => ({
                    role: m.role,
                    content: m.content,
                })),
            });

            return { text: response.output_text.trim() || "(no response)", usage: openaiUsage(response.usage) };
        });
    }

    async chatStateful(userContent: string): Promise<ProviderReply> {
        if (!this.conversationId) {
            throw new Error("Provider not initialized. Call init() first.");
        }

        return wrapProviderCall("openai", "stateful chat", async () => {
            const response = await this.client.responses.create({
                model: this.model,
                conversation: this.conversationId!,
                instructions: this.systemPrompt,
                input: userContent,
            });

            return { text: response.output_text.trim() || "(no response)", usage: openaiUsage(response.usage) };
        });
    }

    async cleanup(): Promise<void> {
        try {
            if (this.conversationId) {
                await this.client.conversations.delete(this.conversationId);
            }
        } catch {
            // Ignore cleanup errors
        }
        this.conversationId = undefined;
        this.systemPrompt = undefined;
    }
}
