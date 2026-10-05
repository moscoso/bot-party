import { Agent } from "../agent/agent";
import type { AIProvider, ProviderType } from "../agent/providers/types";
import { DecisionSpec, GameRecord, Recap, formatInstructions, parseReply, validateValues } from "../engine";
import { buildTranscript } from "./transcript";

const RECAP_SPEC: DecisionSpec = {
    kind: "recap",
    title: "Game recap",
    prompt: "",
    thought: false,
    fields: [
        { name: "HEADLINE", type: "text", label: "Headline", hint: "a punchy headline for this game", maxWords: 12 },
        { name: "SUMMARY", type: "text", label: "Summary", hint: "3-4 sentences on how the game unfolded and why it ended that way", maxWords: 90 },
        { name: "MVP", type: "text", label: "MVP", hint: "player name - why they were the most valuable player", maxWords: 30 },
        { name: "BEST_BLUFF", type: "text", label: "Best bluff", hint: "player name - the best lie or misdirection (or 'none')", maxWords: 30 },
        { name: "BIGGEST_BLUNDER", type: "text", label: "Biggest blunder", hint: "player name - the worst mistake", maxWords: 30 },
    ],
};

/** Ask a model to write a sports-commentary style recap of a finished game */
export async function generateRecap(
    record: GameRecord,
    options: { provider: ProviderType; model?: string; providerInstance?: AIProvider },
): Promise<Recap> {
    const agent = new Agent({
        name: "Commentator",
        provider: options.provider,
        model: options.model,
        providerInstance: options.providerInstance,
        systemPrompt: "You are a witty, sharp commentator for AI party games. You've just watched a full game with every hidden role revealed. Be specific - name players and quote their moves. Fun, but fair.",
    });
    try {
        const transcript = buildTranscript(record, { spoilers: true, plans: false });
        const reply = await agent.say(`Here's the full transcript of a game of ${record.gameName}, with every secret revealed:\n\n${transcript}\n\n${formatInstructions(RECAP_SPEC)}`);
        const { values, errors } = validateValues(RECAP_SPEC, parseReply(reply.text, RECAP_SPEC.fields.map(f => f.name)));
        if (errors.length) throw new Error(`Recap reply was incomplete: ${errors.join("; ")}`);
        return {
            headline: values.HEADLINE,
            summary: values.SUMMARY,
            mvp: values.MVP,
            bestBluff: values.BEST_BLUFF,
            biggestBlunder: values.BIGGEST_BLUNDER,
            provider: agent.providerType,
            model: agent.model,
            createdAt: new Date().toISOString(),
        };
    } finally {
        await agent.cleanup();
    }
}
