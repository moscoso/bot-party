# Event format (v1)

Everything that happens in a Bot Party game is an **event**. The web board, the log, replays, stats, and any external renderer (for example an Unreal Engine project with MetaHumans) all read the same events. This document is the contract between Bot Party and those consumers.

- **Version:** `EVENT_SCHEMA_VERSION = 1` (`src/engine/types.ts`). It's sent in `session.started` (`schemaVersion`), stored on records (`eventSchema`) and in exports.
- **Compatibility:** adding an optional field or a new event type keeps the version. Renaming or removing a field, or changing what one means, bumps it. Consumers should ignore event types and fields they don't know.
- **Enforced:** `src/engine/contract.test.ts` plays every game with random players and checks every event against the tables below.

## Getting events

| Situation | Where |
|---|---|
| Live game | `GET /api/sessions/:id/stream?viewer=...` (server-sent events, one event per `data:` line). It replays everything first and honours `Last-Event-ID` to resume. |
| Finished game | `GET /api/replays/:id` → `record.events` |
| Offline renderer | `npm run export -- <replayId> [--voice]` → `exports/<game>-<id>/replay.json` plus `audio/` |

A live game and a replay are the same list of events. A renderer built around "take the next event, perform it" can use either.

## Envelope

```ts
{
  seq: number;        // 1, 2, 3... in order, no gaps
  at: number;         // ms since the game started (never decreases)
  type: string;       // a core type below, or "<gameId>.<name>"
  visibility: { scope: "public" }
            | { scope: "players", playerIds: string[] }   // only these seats (and all-seeing viewers)
            | { scope: "spectators" };                    // only all-seeing viewers: secrets, AI plans, prompts
  data: object;       // depends on type
  text?: string;      // a readable line for logs and narration
}
```

**Viewers:** `omniscient` sees everything; `audience` sees `public` only; `player:<id>` sees `public` plus events for that seat. Live streams are filtered on the server. For a replay, filter yourself: a viewer can see an event if the viewer is omniscient, the scope is public, or the scope is players and includes the viewer.

**Players:** `session.started.data.players` lists the seats: `{ id, name, kind: "ai"|"human", provider?, model?, mode?, personality?, voice? }`. Every `playerId` in other events is one of these `id`s.

## Core events

Core events mean the same thing in every game. `?` marks optional fields.

| Type | Data | Notes |
|---|---|---|
| `session.started` | `sessionId, gameType, gameName, gameVersion, schemaVersion, seed, players, config` | Always first |
| `session.ended` | `status: "finished"\|"cancelled"\|"error", error?` | Always last |
| `phase.started` | `phase, label, round?, totalRounds?` | e.g. `night`, `day`, `discussion`, `vote`, `reveal` |
| `narration` | `text, tone?: "info"\|"night"\|"dramatic"` | The game speaking |
| `player.briefed` | `playerId, summary` | A seat's secret; visible to that seat only |
| `player.spoke` | `playerId, text, style, to?, label?, tone?, delivery?` | Said out loud. `style`: question, answer, statement, accusation, defense, guess, vote. `to` = who it's aimed at (look at them). |
| `player.reacted` | `playerId, emoji, text, to?, tone?, delivery?` | A quick reaction to someone else's line (at most two per line; whoever the line names reacts first) |
| `player.thought` | `playerId, text, decision, minor?` | An AI's private plan, written before it acts; spectators only. `minor` marks routine decisions (reactions, Secret Hitler's vote every round): viewers list those thoughts but don't play them out by default. Viewers show it as the player's thought, just before the line, vote or action of the same decision (the `decision.resolved` that follows it) |
| `player.status` | `playerId, label, team?` | Short label under a seat (role or team); may be private |
| `player.revealed` | `playerId, role, team, detail?` | End-of-game reveal |
| `decision.requested` | `decisionId, playerId, kind, title, prompt?, fields?` | A seat starts deciding (start a "thinking" idle); human seats get `prompt` and `fields` |
| `decision.resolved` | `decisionId, playerId, kind, values, source: "ai"\|"human"\|"fallback", error?` | The seat finished deciding |
| `vote.cast` | `ballot, voterId, choice, reason?, tone?, delivery?` | Simultaneous votes are revealed together |
| `vote.tallied` | `ballot, title, counts, outcome, margin` | `counts` maps choice to number |
| `board.status` | `entries: { key, label, value }[]` | Status bar; keep the latest value per key |
| `board.grid` | `columns, cells: { text, color?, revealed? }[]` | A card grid (Codenames words). A public version plus keyed versions for some seats; keep the latest one you can see. |
| `game.ended` | `winningTeams, winners, reason` | |
| `ai.created` | `playerId, provider, model, mode, systemPrompt` | Spectators only |
| `ai.exchange` | `playerId, decision, prompt, response, ms, attempt, inputTokens?, outputTokens?, cachedInputTokens?, cacheWriteTokens?` | Spectators only; for prompt inspection and cost. `inputTokens` includes the cached and cache-written ones; `outputTokens` includes thinking |
| `error` | `message, playerId?` | |

### Game-specific events

These are named `<gameId>.<name>`. They're stable within a game's `gameVersion`, but a generic renderer can ignore them:

- **Spyfall:** `spyfall.accusation` and `spyfall.guess` (spectator-only bookkeeping for highlights).
- **ONUW:**
  - `onuw.info`: a seat's private night info, written from that player's point of view.
  - `onuw.night`: what really happened at night, for spectators.
  - `onuw.claim`: a public role claim.
  - `onuw.result`: the final state, for spectators.
- **Codenames:**
  - `codenames.clue`: a spymaster's intended words, spectators only.
  - `codenames.reveal`: a word touched, with its color and the remaining counts.
  - `codenames.turn`: a turn summary.
  - `codenames.result`: the final state.
- **Secret Hitler:**
  - `secret-hitler.info`: a seat's private information (the Fascists at night, the policies a President drew or a Chancellor was handed, a peek, an investigation result), written from that player's point of view.
  - `secret-hitler.government`: each election, with who voted Ja! and Nein.
  - `secret-hitler.policy`: a policy enacted, by a government or by chaos, with both track counts.
  - `secret-hitler.claim`: what a President, Chancellor or investigating President says they saw (`claim` is null when they wouldn't say).
  - `secret-hitler.veto` and `secret-hitler.execution`: a veto decided, a player executed.
  - `secret-hitler.legislation`, `secret-hitler.investigation` and `secret-hitler.result`: what really happened, for spectators (the highlights compare claims against them).

## What is spoken, and by whom

`spokenLine(event)` in `src/engine/spoken.ts` is the rule. The web board follows the same rule, so voice tracks and the browser use identical lines. Only **public** events are spoken.

| Event | Speaker | Text |
|---|---|---|
| `player.spoke` | `playerId` | `text` |
| `player.reacted` | `playerId` | `text` |
| `vote.cast` with a `reason` | `voterId` | `reason` (except bookkeeping like `(accuser)`) |
| `narration` with tone `night` or `dramatic` | narrator | `text` |
| `vote.tallied` | narrator | `outcome` |
| `game.ended` | narrator | the event's `text` |

Emoji are stripped before speech (`speechText`).

## Tones

Spoken lines from AI players carry a `tone`: the emotion they're delivered with. The vocabulary is MetaHuman's audio-driven animation mood list (`EAudioDrivenAnimationMood`, checked against Unreal Engine 5.8), one mood per tone, so it maps straight onto a facial mood for the offline audio solve or the real-time audio Live Link:

| `tone` | MetaHuman mood (enum entry, editor label) |
|---|---|
| `neutral` | `Neutral` |
| `happy` | `Happiness` (Happy) |
| `confident` | `Confidence` (Confident) |
| `excited` | `Excitement` (Excited) |
| `playful` | `Playfulness` (Playful) |
| `sad` | `Sadness` (Sad) |
| `bored` | `Boredom` (Bored) |
| `fear` | `Fear` |
| `confused` | `Confusion` (Confused) |
| `disgust` | `Disgust` |
| `anger` | `Anger` |
| `surprise` | `Surprise` |

The same table is `METAHUMAN_MOOD` in `src/engine/tones.ts`, and `toneToMetaHumanMood` in exports (tone to enum entry name; in Unreal Python the entry `Happiness` is `unreal.AudioDrivenAnimationMood.HAPPINESS`). Lines without a tone (human players, narrator) are neutral. Codenames spymasters keep a poker face, so their clues carry no tone.

AI lines can also carry a `delivery`: the player's own actor's note for the line, a few words like "mock outrage" or "low and conspiratorial". `tone` stays the coarse mood for faces and MetaHumans; `delivery` is the finer direction that voices which take it (Qwen3-TTS) perform. Exports include it on each spoken line.

## Voices

- Two providers voice lines: **Qwen3-TTS** on your own GPU (`qwen`, through the voice server in `tts-server/`) and **ElevenLabs** (`elevenlabs`).
- Each seat has a fixed `voice`, stored in the record: the one picked for it at setup, or else the next unused voice from the default provider's pool. If a provider doesn't have a seat's voice (the game was started with the other one), it uses that seat's voice from its own pool. The narrator's voice is in the voice manifest.
- A clip is made on request (`POST /api/voice/line`) and cached by model, voice and text, plus the performance direction for providers that take one. Qwen3-TTS performs each line in its `tone` and `delivery` (see `TONE_DIRECTION` in `src/voice/qwen.ts`; the narrator has its own direction), so the same words performed differently are a different clip. A thought (`aside: true`) is said quietly to themselves (`ASIDE_DIRECTION`). ElevenLabs ignores tones and asides. `spokenLine()` never includes thoughts: they aren't said at the table, so voice tracks and exports leave them out.
- `GET /api/voice/<clipId>.mp3` returns the audio; `.json` returns `{ id, provider, voice, model, text, tone?, delivery?, direction?, durationMs, words: [{ text, startMs, endMs }] }`. The word timings are for lip sync or highlighting. ElevenLabs provides them through character alignment; for Qwen3-TTS they come from forced alignment (wav2vec2) of the finished audio.
- **Voice track:** `POST /api/replays/:id/voice` (or `npm run export -- <id> --voice`) voices every spoken line and stores a manifest on the record:

```ts
record.voice = {
  provider: "qwen" | "elevenlabs", model, narratorVoice, createdAt,
  lines: { [seq]: { clipId, voice, speakerId /* null = narrator */, text, durationMs, tone?, delivery? } }
}
```

## Driving a renderer

A suggested loop for a 3D client, live or offline:

1. On `session.started`, place the seats, assign voices and faces, and keep the seat order.
2. Keep a queue of events and perform them one at a time:
   - `decision.requested` → "thinking" idle for that seat; `decision.resolved` → back to normal.
   - `player.spoke` / `player.reacted` → play the clip (lip sync from `words`), apply the `tone` mood, look at `to` if present.
   - `vote.cast` → point at `choice`; `vote.tallied` → reveal beat; `phase.started` with `night` → lights down.
   - `player.revealed` / `game.ended` → reveal and celebration.
3. Hold each spoken line for its clip's `durationMs`, or a reading time if there's no audio.
4. Offline, you can look ahead to prepare clips and camera cuts. Live, you can't: don't depend on knowing the next event.
