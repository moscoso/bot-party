import type { AIProvider, ChatMessage, ProviderReply, ProviderType } from "./types";
import { PROVIDER_CATALOG } from "./catalog";

const LINES: Record<string, string[]> = {
    PLAN: ["Keep my cards close and watch who talks too much.", "Push a little and see who flinches.", "Stay vague, stay alive."],
    QUESTION: ["What's the first thing you'd grab if the lights went out?", "How'd you end up here today, honestly?", "What's the dress code like for you?", "Who here would you trust with your wallet?"],
    ANSWER: ["Depends who's asking, honestly.", "Same as always - way too early.", "Let's just say comfy shoes matter.", "Ask me again after coffee."],
    STATEMENT: ["I'm the Seer and I looked at someone sketchy last night. Not saying who yet.", "Nobody's mentioned the center cards and that bugs me.", "I'm a simple villager. I slept. That's my whole story.", "Whoever goes quiet next is my suspect."],
    REASON: ["Their answers felt rehearsed.", "Gut feeling, and my gut is never wrong.", "Too quiet for too long.", "The story didn't add up."],
    WHY: ["Their answers felt rehearsed.", "They dodged twice."],
    DEFENSE: ["Me? I've been the most helpful person at this table!", "Check my answers - every one of them fits."],
    // "-" stays quiet
    REACTION: ["Ooh, spicy.", "That's suspicious...", "Bold move.", "-", "Wait, what?", "I like it."],
    DELIVERY: ["mock outrage", "low and conspiratorial", "dripping sarcasm", "nervous laugh, then defiant", "slow and deadly calm", "-"],
    EMOJI: ["🤔", "😏", "😂", "😳", "🙄"],
    CLUE: ["Zephyr", "Quibble", "Nostalgia", "Velvet", "Gravity", "Rumble", "Sparkle", "Mystery"],
    INTENDED: ["-"],
    COMMENT: ["Feels right to me.", "Risky, but let's go.", "That one screams the clue.", "I trust it."],
    SPEECH: ["Trust me, this is the safe government.", "I drew garbage, I passed what I could.", "Don't look at me, look at the deck.", "You'll thank me in two rounds.", "Something about that story smells."],
};

/** Choices that mean "don't act" */
const SKIP = /^(skip|nobody|no claim|STOP)$/;

function randomOf<T>(items: T[]): T {
    return items[Math.floor(Math.random() * items.length)];
}

function line(field: string, call: number): string {
    const options = LINES[field] ?? ["Fair enough."];
    return options[call % options.length];
}

/**
 * A fake provider for trying the app without API keys (DEMO_AI=1). It answers every
 * decision with valid but random choices and canned lines, after a short "thinking" pause.
 */
export class DemoProvider implements AIProvider {
    readonly type: ProviderType;
    readonly displayName: string;
    readonly model = "demo";
    readonly supportsStateful = true;
    private calls = 0;

    constructor(type: ProviderType = "openai", private readonly delayMs = 400) {
        this.type = type;
        this.displayName = PROVIDER_CATALOG[type].displayName;
    }

    async init(): Promise<void> {}
    async cleanup(): Promise<void> {}

    async chat(messages: ChatMessage[]): Promise<ProviderReply> {
        return this.reply([...messages].reverse().find(m => m.role === "user")?.content ?? "");
    }

    async chatStateful(userContent: string): Promise<ProviderReply> {
        return this.reply(userContent);
    }

    private async reply(prompt: string): Promise<ProviderReply> {
        await new Promise(resolve => setTimeout(resolve, this.delayMs * (0.5 + Math.random())));
        const call = this.calls++;
        const out: string[] = [];
        // Usually act; rarely pass on every skippable choice at once (e.g. "nobody" for both swaps)
        const acting = Math.random() < 0.85;
        // Don't pick the same option twice in one reply (e.g. two different players to swap)
        const used = new Set<string>();
        for (const raw of prompt.split("\n")) {
            const choice = raw.match(/^([A-Z][A-Z_]*): <one of: (.+)>$/);
            if (choice) {
                const options = choice[2].split(" | ");
                const skip = options.find(o => SKIP.test(o));
                const useful = options.filter(o => !SKIP.test(o));
                const fresh = (useful.length ? useful : options).filter(o => !used.has(o));
                const pick = !acting && skip ? skip : randomOf(fresh.length ? fresh : useful.length ? useful : options);
                used.add(pick);
                out.push(`${choice[1]}: ${pick}`);
                continue;
            }
            const text = raw.match(/^([A-Z][A-Z_]*): <(.+)>$/);
            if (text) out.push(`${text[1]}: ${line(text[1], call + out.length)}`);
        }
        const text = out.join("\n") || "Interesting.";
        return { text, usage: { inputTokens: Math.ceil(prompt.length / 4), outputTokens: Math.ceil(text.length / 4) } };
    }
}
