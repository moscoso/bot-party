import type { Interface as ReadlineInterface } from "node:readline/promises";
import type { Agent } from "../agent/agent";
import type { ProviderUsage } from "../agent/providers/types";
import { DecisionSpec, DecisionValues, PLAN_FIELD, fallbackValues, formatInstructions, matchChoice, parseReply, validateValues } from "./decisions";
import type { Rng } from "./rng";
import type { GameEvent, PlayerId, Seat } from "./types";

export interface DecisionRequest extends DecisionSpec {
    id: string;
    playerId: PlayerId;
}

export interface DecisionResult {
    values: DecisionValues;
    thought?: string;
    source: "ai" | "human" | "fallback";
    error?: string;
}

/** Anything that can sit in a seat: an AI agent, a terminal user, a browser user */
export interface PlayerController {
    readonly kind: "ai" | "human";
    /** Called for every event this player is allowed to see */
    observe(event: GameEvent): void;
    decide(request: DecisionRequest, signal: AbortSignal): Promise<DecisionResult>;
    dispose(): Promise<void>;
}

export class SessionAbortedError extends Error {
    constructor(reason = "Game cancelled") {
        super(reason);
        this.name = "SessionAbortedError";
    }
}

/** Event types that are bookkeeping rather than things that happened at the table */
const NOT_OBSERVED = new Set([
    "session.started", "session.ended", "decision.requested", "decision.resolved",
    "ai.created", "ai.exchange", "player.thought", "player.status", "board.status", "error",
]);

/**
 * The line an AI player should remember for an event, or null to skip it.
 * Skips what the player itself said (it's already in its own history).
 */
export function observationFor(event: GameEvent, selfId: PlayerId): string | null {
    if (NOT_OBSERVED.has(event.type) || !event.text) return null;
    const data = event.data as { playerId?: string; voterId?: string };
    if ((event.type === "player.spoke" || event.type === "player.reacted") && data.playerId === selfId) return null;
    if (event.type === "player.briefed") return null; // the brief is already the system prompt
    if (event.type === "vote.cast" && data.voterId === selfId) return null;
    return event.text;
}

export interface AIExchange {
    decision: string;
    prompt: string;
    response: string;
    ms: number;
    usage?: ProviderUsage;
    attempt: number;
}

export class AIController implements PlayerController {
    readonly kind = "ai";
    private news: string[] = [];

    constructor(
        private readonly seat: Seat,
        readonly agent: Agent,
        private readonly hooks: { rng: Rng; onExchange: (exchange: AIExchange) => void },
    ) {}

    observe(event: GameEvent): void {
        const line = observationFor(event, this.seat.id);
        if (line) this.news.push(line);
    }

    async decide(request: DecisionRequest, signal: AbortSignal): Promise<DecisionResult> {
        const recap = this.news.splice(0).map(line => line.trim()).filter(Boolean);
        let prompt = [
            // Phase changes ("— Day —") read as headings; everything else is a bullet
            recap.length ? `Since your last turn:\n${recap.map(line => (line.startsWith("—") ? line : `- ${line}`)).join("\n")}` : "",
            `== ${request.title} ==\n${request.prompt}`,
            formatInstructions(request),
        ].filter(Boolean).join("\n\n");

        let thought: string | undefined;
        let errors: string[] = [];
        for (let attempt = 1; attempt <= 2; attempt++) {
            if (signal.aborted) throw new SessionAbortedError(String(signal.reason ?? "Game cancelled"));
            const reply = await this.ask(prompt, request.kind, attempt);
            const raw = parseReply(reply, request.fields.map(f => f.name));
            thought = raw[PLAN_FIELD] || thought;
            const result = validateValues(request, raw);
            if (result.errors.length === 0) return { values: result.values, thought, source: "ai" };
            errors = result.errors;
            prompt = `Your reply couldn't be used: ${errors.join("; ")}.\n\n${formatInstructions(request)}`;
        }
        return { values: fallbackValues(request, this.hooks.rng), thought, source: "fallback", error: errors.join("; ") };
    }

    private async ask(prompt: string, decision: string, attempt: number): Promise<string> {
        let reply;
        try {
            reply = await this.agent.say(prompt);
        } catch {
            // The SDKs already retry transient failures; one more try covers flaky moments, then the game stops
            await new Promise(resolve => setTimeout(resolve, 1500));
            reply = await this.agent.say(prompt);
        }
        this.hooks.onExchange({ decision, prompt, response: reply.text, ms: reply.ms, usage: reply.usage, attempt });
        return reply.text;
    }

    async dispose(): Promise<void> {
        await this.agent.cleanup();
    }
}

/** A human answering in the terminal. Prints only what this player is allowed to see. */
export class ConsoleHumanController implements PlayerController {
    readonly kind = "human";

    constructor(
        private readonly seat: Seat,
        private readonly rl: ReadlineInterface,
        private readonly write: (line: string) => void = line => console.log(line),
    ) {}

    observe(event: GameEvent): void {
        if (NOT_OBSERVED.has(event.type) || !event.text) return;
        this.write(event.text);
    }

    async decide(request: DecisionRequest): Promise<DecisionResult> {
        this.write(`\n👉 ${this.seat.name}, ${request.title}\n${request.prompt}`);
        for (;;) {
            const raw: DecisionValues = {};
            for (const field of request.fields) {
                if (field.type === "choice") {
                    this.write(`${field.label}:`);
                    field.options.forEach((o, i) => this.write(`  [${i + 1}] ${o.label ?? o.value}`));
                    for (;;) {
                        const input = (await this.rl.question("> ")).trim();
                        const byNumber = field.options[Number(input) - 1];
                        const option = byNumber ?? matchChoice(input, field.options);
                        if (option) { raw[field.name] = option.value; break; }
                        this.write("Pick one of the options above (number or name).");
                    }
                } else {
                    for (;;) {
                        const input = (await this.rl.question(`${field.label}: `)).trim();
                        if (input) { raw[field.name] = input; break; }
                    }
                }
            }
            const { values, errors } = validateValues(request, raw);
            if (errors.length === 0) return { values, source: "human" };
            this.write(`That doesn't work: ${errors.join("; ")}`);
        }
    }

    async dispose(): Promise<void> {}
}

interface Waiting {
    request: DecisionRequest;
    resolve: (result: DecisionResult) => void;
}

/** A human answering from another process (the web UI). Decisions wait until submit() is called. */
export class RemoteHumanController implements PlayerController {
    readonly kind = "human";
    private waiting = new Map<string, Waiting>();

    observe(): void {
        // Web viewers get their own filtered event stream
    }

    decide(request: DecisionRequest, signal: AbortSignal): Promise<DecisionResult> {
        return new Promise((resolve, reject) => {
            this.waiting.set(request.id, { request, resolve });
            signal.addEventListener("abort", () => {
                this.waiting.delete(request.id);
                reject(new SessionAbortedError(String(signal.reason ?? "Game cancelled")));
            }, { once: true });
        });
    }

    /** Validate and deliver a submitted decision */
    submit(decisionId: string, raw: DecisionValues): { ok: true } | { ok: false; errors: string[] } {
        const entry = this.waiting.get(decisionId);
        if (!entry) return { ok: false, errors: ["This decision is no longer waiting for an answer"] };
        const { values, errors } = validateValues(entry.request, raw);
        if (errors.length) return { ok: false, errors };
        this.waiting.delete(decisionId);
        entry.resolve({ values, source: "human" });
        return { ok: true };
    }

    pending(): DecisionRequest[] {
        return [...this.waiting.values()].map(w => w.request);
    }

    async dispose(): Promise<void> {}
}
