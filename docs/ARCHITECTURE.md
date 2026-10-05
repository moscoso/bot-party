# Architecture

Bot Party is a game-agnostic engine with games plugged into it. Everything above the engine (server, web UI, replays, stats) works from the engine's events, so a new game gets all of it for free.

## Layers

```
 Web UI (public/)          board, log, forms, replays, stats - renders events, no game-specific code
 HTTP API (src/server)     sessions, SSE streams per viewer, replays, stats, content
 Records (src/records)     replay store, drama score, leaderboards, balance, cost, transcripts, recaps
 Games (src/games)         spyfall/, onuw/, codenames/ - rules, prompts, decision specs, highlight moments
 Engine (src/engine)       GameSession, events + visibility, decisions, controllers, personalities, RNG
 Agent (src/agent)         Agent (history, usage) and provider adapters (OpenAI, Anthropic, Gemini, demo)
```

Dependencies point down only. Games depend on the engine; the engine knows nothing about any game.

## Core concepts

### Events and visibility

The full, versioned event contract is in [EVENTS.md](EVENTS.md); `src/engine/contract.test.ts` checks every game against it.

Everything that happens is a `GameEvent`: `{ seq, at, type, visibility, data, text }`.

- `type` is either a **core** type every consumer understands (`player.spoke`, `vote.cast`, `vote.tallied`, `player.revealed`, `game.ended`, `phase.started`, `board.status`, ...; see `CoreEventData` in `src/engine/types.ts`), or a game-specific `"<gameId>.<name>"` type such as `onuw.claim`.
- `visibility` says who may see it: `public`, `players` (specific seats), or `spectators` (only all-seeing viewers: secrets, AI plans, prompts).
- `text` is the human-readable line used by logs, AI observations and transcripts.

Three kinds of **viewer** read the stream: `omniscient`, `audience` (public only), and `player:<id>`. The same rule (`canSee`) filters the browser's SSE stream, the replay viewer and what each AI is told.

### Observations: how AIs learn what happened

Each seat has a `PlayerController`. Every event the seat may see is passed to its `observe()`. The AI controller collects the event texts and prepends them to its next prompt ("Since your last turn: ..."). AI players therefore hear all public table talk and their own secrets, and nothing else. Private night info can't leak, because it's never delivered.

### Decisions

Games never call providers directly. They describe a decision:

```ts
await ctx.decide(playerId, {
    kind: "onuw.robber",
    title: "Night - Robber",
    prompt: "You may swap your card with another player's card...",
    fields: [{ name: "TARGET", type: "choice", label: "Who to rob", options: [...players, { value: "skip" }] }],
});
```

From that one spec the engine:
- writes the reply format for AI players (`TARGET: <one of: Alice | Bob | skip>`, plus a private `PLAN` line);
- parses and validates the reply, matching choices loosely ("the beach" → `Beach`). It retries once with feedback, then falls back to a valid random answer so a game never stalls;
- builds the form for a human seat (web or terminal).

`ctx.decideAll` asks several players at once for simultaneous moves such as votes. Nobody sees the others' answers until the game reveals them.

> The private field is called `PLAN` on purpose. Asking a model to write out its "private reasoning" trips Anthropic's reasoning-extraction classifier on current Claude models.

### Sessions

`GameSession` runs one game: it names seats, deals with a seeded RNG (same seed, same setup), creates AI agents with the game's system prompts plus personality, delivers observations, enforces an optional token budget, supports cancellation, and produces a `GameRecord` (the full event log, outcome, usage and seed). The server's `SessionManager` runs several sessions at once and saves finished records.

## Adding a game

1. Create `src/games/<id>/index.ts` exporting a `GameDefinition`:

```ts
import { GameDefinition, readConfigFields, PUBLIC } from "../../engine";

export function createMyGame(): GameDefinition<{ rounds: number }> {
    const fields = () => [{ key: "rounds", label: "Rounds", type: "number" as const, default: 3, min: 1, max: 10 }];
    return {
        id: "mygame", name: "My Game", version: "2026.10.1",
        tagline: "...", description: "...", rules: ["..."],
        minPlayers: 3, maxPlayers: 8, minutes: [3, 6], tags: ["hidden role"],
        configFields: fields,
        parseConfig: raw => readConfigFields(fields(), raw) as { rounds: number },
        async run(ctx) {
            // 1. Deal secrets with ctx.rng, then brief everyone (creates the AI players)
            await ctx.brief(Object.fromEntries(ctx.players.map(p => [p.id, { prompt: "rules + your secret", summary: "your secret" }])));
            // 2. Play: emit events, ask for decisions
            ctx.phase("talk", "Discussion");
            const { STATEMENT } = await ctx.decide(ctx.players[0].id, { kind: "mygame.talk", title: "Speak", prompt: "...", fields: [{ name: "STATEMENT", type: "text", label: "What you say" }] });
            ctx.say(ctx.players[0].id, STATEMENT, "statement");
            // 3. Reveal and finish
            ctx.emit("game.ended", { winningTeams: ["village"], winners: [], reason: "..." });
            return { winningTeams: ["village"], winners: [], reason: "...", roles: {}, tags: {} };
        },
    };
}
```

2. Register it in `src/games/registry.ts`.
3. Write tests that play whole games with `MockAIProvider` and steer them through each ending (see `src/games/onuw/onuw.test.ts`).

What you get without extra work: the setup form (from `configFields`), presets, the visual board and log (from core events), web and terminal human play, viewer filtering, replays, drama scoring, leaderboards, balance reports by your outcome `tags`, transcripts and recaps.

Guidelines:
- Use core event types where they fit (`player.spoke`, `vote.cast`, `vote.tallied`, `player.revealed`, `board.status`, `player.status` with an optional `team`, and `board.grid` for word or card grids) so the board renders them. Put game-only data in `"<id>.<name>"` events.
- Give every event a `text`; AIs and logs read it. Write private texts from that player's perspective.
- Use `ctx.rng` for all randomness so seeds reproduce games.
- Implement `findMoments(record)` to feed the drama score with your game's highlights.
- Bump `version` when rules or prompts change, so stats compare like with like.
- Text fields can be `optional` (the AI answers `-` to skip, and humans can leave them blank). Use this for nice-to-have information such as a Codenames spymaster saying which words a clue means.
- For information only some players have, emit two versions of the same event: a public one, and a fuller one with `only(...)` visibility. Viewers keep the latest version they can see. Codenames uses this for the key.

## Providers

`src/agent/providers/catalog.ts` holds each provider's display name, stateful support, default model and env vars. Adapters implement `AIProvider` (`chat`, optional `chatStateful`, token usage). `Agent` keeps client-side history (stateless mode) or relies on the provider's server-side history (stateful mode). `npm run check-models` checks the configured models against each provider's live model list.
