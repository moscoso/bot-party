import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { AIProvider, ChatMessage, ProviderReply, ProviderType, ProviderUsage } from "./types";
import { getAPIKey, wrapProviderCall } from "./validation";
import { PROVIDER_CATALOG, resolveModel } from "./catalog";

dotenv.config();

/**
 * Gemini counts the cached part inside the prompt and reports thinking separately from the reply,
 * but bills thinking as output. When a total is reported, output never exceeds total - input,
 * so thoughts are not counted twice if an API already folds them into the reply count.
 */
export function geminiUsage(usage: { prompt?: number; cached?: number; reply?: number; thoughts?: number; toolUse?: number; total?: number }): ProviderUsage {
    const inputTokens = (usage.prompt ?? 0) + (usage.toolUse ?? 0);
    const reply = usage.reply ?? 0;
    let outputTokens = reply + (usage.thoughts ?? 0);
    if (usage.total !== undefined) outputTokens = Math.max(reply, Math.min(outputTokens, usage.total - inputTokens));
    return { inputTokens, outputTokens, cachedInputTokens: usage.cached ?? 0 };
}

export class GoogleProvider implements AIProvider {
    readonly type: ProviderType = "google";
    readonly displayName = PROVIDER_CATALOG.google.displayName;
    readonly supportsStateful = PROVIDER_CATALOG.google.supportsStateful;
    readonly model: string;

    private client: GoogleGenAI;
    private systemPrompt?: string;

    // Stateful mode state (Interactions API chains turns by previous interaction ID)
    private lastInteractionId?: string;

    constructor(model?: string) {
        this.client = new GoogleGenAI({ apiKey: getAPIKey("google") });
        this.model = resolveModel("google", model);
    }

    async init(systemPrompt: string): Promise<void> {
        this.systemPrompt = systemPrompt;
        this.lastInteractionId = undefined;
        // Stateful mode initialization is lazy - first interaction creates the chain
    }

    async chat(messages: ChatMessage[]): Promise<ProviderReply> {
        return wrapProviderCall("google", "chat completion", async () => {
            const systemMessage = messages.find(m => m.role === "system");
            const response = await this.client.models.generateContent({
                model: this.model,
                // Gemini uses "user" and "model" roles
                contents: messages
                    .filter(m => m.role !== "system")
                    .map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
                config: systemMessage ? { systemInstruction: systemMessage.content } : undefined,
            });

            const m = response.usageMetadata;
            const usage = m ? geminiUsage({
                prompt: m.promptTokenCount, cached: m.cachedContentTokenCount, reply: m.candidatesTokenCount,
                thoughts: m.thoughtsTokenCount, toolUse: m.toolUsePromptTokenCount, total: m.totalTokenCount,
            }) : undefined;
            return { text: response.text?.trim() || "(no response)", usage };
        });
    }

    async chatStateful(userContent: string): Promise<ProviderReply> {
        return wrapProviderCall("google", "stateful chat", async () => {
            // See: https://ai.google.dev/gemini-api/docs/interactions
            const interaction = await this.client.interactions.create({
                model: this.model,
                input: userContent,
                // System instruction goes on the first turn; later turns chain to it
                ...(this.lastInteractionId
                    ? { previous_interaction_id: this.lastInteractionId }
                    : { system_instruction: this.systemPrompt }),
            });
            this.lastInteractionId = interaction.id;

            const u = interaction.usage;
            const usage = u ? geminiUsage({
                prompt: u.total_input_tokens, cached: u.total_cached_tokens, reply: u.total_output_tokens,
                thoughts: u.total_thought_tokens, toolUse: u.total_tool_use_tokens, total: u.total_tokens,
            }) : undefined;
            return { text: interaction.output_text?.trim() || "(no response)", usage };
        });
    }

    async cleanup(): Promise<void> {
        // Interactions are automatically cleaned up by Google after retention period
        this.lastInteractionId = undefined;
        this.systemPrompt = undefined;
    }
}
