import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { AIProvider, ChatMessage, ProviderReply, ProviderType } from "./types";
import { getAPIKey, wrapProviderCall } from "./validation";
import { PROVIDER_CATALOG, resolveModel } from "./catalog";

dotenv.config();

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

            const usage = response.usageMetadata
                ? { inputTokens: response.usageMetadata.promptTokenCount ?? 0, outputTokens: response.usageMetadata.candidatesTokenCount ?? 0 }
                : undefined;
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

            const usage = interaction.usage
                ? { inputTokens: interaction.usage.total_input_tokens ?? 0, outputTokens: interaction.usage.total_output_tokens ?? 0 }
                : undefined;
            return { text: interaction.output_text?.trim() || "(no response)", usage };
        });
    }

    async cleanup(): Promise<void> {
        // Interactions are automatically cleaned up by Google after retention period
        this.lastInteractionId = undefined;
        this.systemPrompt = undefined;
    }
}
