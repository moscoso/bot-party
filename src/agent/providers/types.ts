/** Supported AI providers */
export type ProviderType = "openai" | "anthropic" | "google";

/** Standard message format used across all providers */
export interface ChatMessage {
    role: "system" | "user" | "assistant";
    content: string;
}

/**
 * Token usage for one call, normalized so every provider is priced the same way
 * (each adapter maps its API's fields onto these; see src/records/pricing.ts).
 */
export interface ProviderUsage {
    /** Every prompt token, including the cached and cache-written ones below */
    inputTokens: number;
    /** Every billed output token, including reasoning/thinking */
    outputTokens: number;
    /** Part of inputTokens read from the provider's prompt cache (billed at the cheaper cached rate) */
    cachedInputTokens?: number;
    /** Part of inputTokens written to the prompt cache (billed at the cache-write rate) */
    cacheWriteTokens?: number;
}

/** A provider's reply: the text plus usage when the API reports it */
export interface ProviderReply {
    text: string;
    usage?: ProviderUsage;
}

/** Provider interface - all AI providers must implement this */
export interface AIProvider {
    /** Provider identifier */
    readonly type: ProviderType;

    /** Display name for the agent (e.g., "GPT", "Claude", "Gemini") */
    readonly displayName: string;

    /** Model ID this provider instance calls */
    readonly model: string;

    /** Whether this provider supports stateful (server-side history) mode */
    readonly supportsStateful: boolean;

    /**
     * Initialize the provider for a conversation.
     * For stateful mode, this sets up the thread/session with the system prompt.
     * For stateless mode, this may be a no-op.
     */
    init(systemPrompt: string): Promise<void>;

    /**
     * Stateless chat - client sends full message history each time.
     * Works with all providers.
     */
    chat(messages: ChatMessage[]): Promise<ProviderReply>;

    /**
     * Stateful chat - provider manages conversation history server-side.
     * Only works if supportsStateful is true. Call init() first.
     * @param userContent - Just the user's message (no history needed)
     */
    chatStateful(userContent: string): Promise<ProviderReply>;

    /**
     * Cleanup any resources (threads, sessions, etc.).
     * Should be called when done with this provider instance.
     */
    cleanup(): Promise<void>;
}

/** Configuration for creating a provider */
export interface ProviderConfig {
    type: ProviderType;
    /** Optional model override (uses provider default if not specified) */
    model?: string;
}
