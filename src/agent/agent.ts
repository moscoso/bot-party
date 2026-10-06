import { AIProvider, ChatMessage, ProviderType, ProviderUsage, createProvider } from "./providers";

export type { ChatMessage };

/** Agent mode: how conversation history is managed when prompting */
export type AgentMode = "stateless" | "stateful";

export type AgentReply = {
    text: string;
    usage?: ProviderUsage;
    /** Wall-clock time of the API call */
    ms: number;
};

export type AgentUsage = {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    /** Part of inputTokens read from the provider's prompt cache */
    cachedInputTokens: number;
    /** Part of inputTokens written to the prompt cache */
    cacheWriteTokens: number;
};

export type AgentOptions = {
    name: string;
    systemPrompt: string;
    /** AI provider to use. Default: "openai" */
    provider?: ProviderType;
    /** Optional model override for the provider */
    model?: string;
    /** "stateless" = client-side history; "stateful" = server-side history. Default: "stateless". */
    mode?: AgentMode;
    /** Use this provider instance instead of creating one (tests, custom backends) */
    providerInstance?: AIProvider;
};

export class Agent {
    public readonly name: string;
    public readonly providerType: ProviderType;
    public readonly displayName: string;
    public readonly model: string;
    public readonly mode: AgentMode;
    public readonly systemPrompt: string;
    public readonly usage: AgentUsage = { calls: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0 };

    private readonly provider: AIProvider;

    // Stateless mode state (client-side history)
    private memory: ChatMessage[] = [];

    /** Resolves when the agent is fully initialized (awaitable before using). */
    public readonly ready: Promise<void>;

    constructor(opts: AgentOptions) {
        this.name = opts.name;
        this.systemPrompt = opts.systemPrompt;
        this.provider = opts.providerInstance ?? createProvider({ type: opts.provider ?? "openai", model: opts.model });
        this.providerType = this.provider.type;
        this.displayName = this.provider.displayName;
        this.model = this.provider.model;

        // Fall back to stateless if the provider doesn't support stateful
        const requestedMode = opts.mode ?? "stateless";
        this.mode = requestedMode === "stateful" && !this.provider.supportsStateful ? "stateless" : requestedMode;

        if (this.mode === "stateless") {
            this.memory.push({ role: "system", content: this.systemPrompt });
            this.ready = Promise.resolve();
        } else {
            // Stateful mode - provider manages history
            this.ready = this.provider.init(this.systemPrompt);
        }
    }

    /** Send a user message and get the reply. Throws on provider errors; history stays consistent so callers can retry. */
    async say(userContent: string): Promise<AgentReply> {
        await this.ready;
        const started = Date.now();

        let reply;
        if (this.mode === "stateless") {
            this.memory.push({ role: "user", content: userContent });
            try {
                reply = await this.provider.chat(this.memory);
            } catch (err) {
                this.memory.pop();
                throw err;
            }
            this.memory.push({ role: "assistant", content: reply.text });
        } else {
            reply = await this.provider.chatStateful(userContent);
        }

        this.usage.calls++;
        this.usage.inputTokens += reply.usage?.inputTokens ?? 0;
        this.usage.outputTokens += reply.usage?.outputTokens ?? 0;
        this.usage.cachedInputTokens += reply.usage?.cachedInputTokens ?? 0;
        this.usage.cacheWriteTokens += reply.usage?.cacheWriteTokens ?? 0;
        return { text: reply.text, usage: reply.usage, ms: Date.now() - started };
    }

    /** Cleanup any provider resources (threads, sessions, etc.). */
    async cleanup(): Promise<void> {
        await this.provider.cleanup();
    }
}
