import type { AIProvider, ChatMessage, ProviderReply, ProviderType } from "../../agent";

export type Responder = (prompt: string, call: number) => string;

/**
 * Answers the engine's "Reply with exactly these lines" block with valid values:
 * picks an option for every `NAME: <one of: a | b>` line and fills text lines with filler.
 * `pick` chooses which option (default: first) so tests can steer games.
 */
export function formatResponder(
    pick: (field: string, options: string[], prompt: string) => string = (_f, o) => o[0],
    fill: (field: string, prompt: string) => string | undefined = () => undefined,
): Responder {
    return (prompt) => {
        const lines: string[] = [];
        for (const line of prompt.split("\n")) {
            const choice = line.match(/^([A-Z][A-Z_]*): <one of: (.+)>$/);
            if (choice) {
                const options = choice[2].split(" | ").map(o => o.trim());
                lines.push(`${choice[1]}: ${pick(choice[1], options, prompt)}`);
                continue;
            }
            const text = line.match(/^([A-Z][A-Z_]*): <(.+)>$/);
            if (text) lines.push(`${text[1]}: ${fill(text[1], prompt) ?? `Mock ${text[1].toLowerCase()} text.`}`);
        }
        return lines.join("\n") || "(no format found)";
    };
}

export class MockAIProvider implements AIProvider {
    readonly type: ProviderType;
    readonly displayName: string;
    readonly model = "mock-model";
    readonly supportsStateful: boolean;

    /** Every user message this provider received, in order */
    readonly prompts: string[] = [];
    systemPrompt = "";
    private calls = 0;

    constructor(
        private responder: Responder = formatResponder(),
        opts: { type?: ProviderType; displayName?: string; supportsStateful?: boolean } = {}
    ) {
        this.type = opts.type ?? "openai";
        this.displayName = opts.displayName ?? "Mock";
        this.supportsStateful = opts.supportsStateful ?? false;
    }

    async init(systemPrompt: string): Promise<void> {
        this.systemPrompt = systemPrompt;
    }

    async chat(messages: ChatMessage[]): Promise<ProviderReply> {
        this.systemPrompt = messages.find(m => m.role === "system")?.content ?? this.systemPrompt;
        const last = [...messages].reverse().find(m => m.role === "user");
        return this.reply(last?.content ?? "");
    }

    async chatStateful(userContent: string): Promise<ProviderReply> {
        if (!this.supportsStateful) throw new Error("Stateful mode not supported by mock provider");
        return this.reply(userContent);
    }

    async cleanup(): Promise<void> {}

    private reply(prompt: string): ProviderReply {
        this.prompts.push(prompt);
        const text = this.responder(prompt, this.calls++);
        return { text, usage: { inputTokens: Math.ceil(prompt.length / 4), outputTokens: Math.ceil(text.length / 4) } };
    }
}
