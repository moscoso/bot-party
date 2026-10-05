import OpenAI from "openai";
import dotenv from "dotenv";
import { ChatMessage } from "../agent";
import { AIProvider, ProviderType } from "./types";
import { getAPIKey, wrapProviderCall } from "./validation";

dotenv.config();

export const DEFAULT_MODEL = "gpt-6-luna";

export class OpenAIProvider implements AIProvider {
    readonly type: ProviderType = "openai";
    readonly displayName = "GPT";
    readonly supportsStateful = true;

    private client: OpenAI;
    private model: string;

    // Stateful mode state (Responses API + Conversations API)
    private systemPrompt?: string;
    private conversationId?: string;

    constructor(model?: string) {
        const apiKey = getAPIKey("openai");
        this.client = new OpenAI({ apiKey });
        this.model = model || process.env.OPENAI_MODEL || DEFAULT_MODEL;
    }

    async init(systemPrompt: string): Promise<void> {
        return wrapProviderCall("openai", "conversation initialization", async () => {
            // Conversation history is stored server-side; instructions are sent with each response
            const conversation = await this.client.conversations.create();
            this.conversationId = conversation.id;
            this.systemPrompt = systemPrompt;
        });
    }

    async chat(messages: ChatMessage[]): Promise<string> {
        return wrapProviderCall("openai", "chat completion", async () => {
            const response = await this.client.responses.create({
                model: this.model,
                store: false,
                input: messages.map(m => ({
                    role: m.role,
                    content: m.content,
                })),
            });

            return response.output_text.trim() || "(no response)";
        });
    }

    async chatStateful(userContent: string): Promise<string> {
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

            return response.output_text.trim() || "(no response)";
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
