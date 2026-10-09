# HTTP API

All endpoints take and return JSON unless noted. Errors return `{ "error": "message" }` with a 4xx/5xx status.

## Providers, games, presets

| Method | Path | Returns |
|---|---|---|
| GET | `/api/health` | `{ ok, demo, availableProviders, providers }` |
| GET | `/api/providers` | Per provider: `displayName`, `vendor`, `supportsStateful`, `configured`, `model` |
| GET | `/api/games` | Every game: info, `configFields`, `presets`, and `stats` (games played, average length and drama) |
| GET | `/api/games/:id` | One game's info, fields and presets |
| GET | `/api/presets` | Table presets (seat templates plus config overrides) |

## Sessions (live games)

### `POST /api/sessions`

```json
{
  "gameType": "onuw",
  "seats": [
    { "kind": "ai", "provider": "anthropic", "personality": "analytical" },
    { "kind": "ai", "provider": "openai", "mode": "stateful", "model": "gpt-6.1-sol" },
    { "kind": "ai", "provider": "google" },
    { "kind": "human", "name": "Chris" }
  ],
  "config": { "deck": "chaos", "dayRounds": 3 },
  "seed": 42,
  "tokenBudget": 300000
}
```

Returns `201` with the session info (`id`, `status`, `seats` with their final names and models...). The game starts immediately. Errors: unknown game (404), bad seats or config (400), too many running games (429).

| Method | Path | Notes |
|---|---|---|
| GET | `/api/sessions` | Sessions in memory (running and recently finished) |
| GET | `/api/sessions/:id` | `status`, `seats`, `usage`, `costUsd`, `unpriced` (models left out of the cost), `recordId` once saved |
| GET | `/api/sessions/:id/stream?viewer=omniscient\|audience\|player:<id>` | Server-sent events, one `GameEvent` per `data:` line. Replays the backlog first; honours `Last-Event-ID` on reconnect. |
| GET | `/api/sessions/:id/decisions?player=<id>` | Decisions waiting on human players |
| POST | `/api/sessions/:id/decisions/:decisionId` | Body `{ "values": { "VOTE": "Claude", "REASON": "..." } }`. `422` with `errors` if invalid. |
| POST | `/api/sessions/:id/cancel` | Stop the game (it won't be saved) |

A `GameEvent` is `{ seq, at, type, visibility, data, text? }`; see `CoreEventData` in `src/engine/types.ts`. Human seats receive `decision.requested` events with `prompt` and `fields`; answer them with the decisions endpoint.

## Replays

| Method | Path | Notes |
|---|---|---|
| GET | `/api/replays?game=&provider=&model=&winner=&q=&favorite=true&sort=recent\|drama\|rating\|duration&limit=` | Summaries: players (with roles and who won), drama score, highlights, rating, tokens, cost |
| GET | `/api/replays/:id` | `{ record, summary, cost }`. The full event log is in `record.events`. |
| GET | `/api/replays/:id/transcript?spoilers=true\|false&plans=true` | Markdown download |
| POST | `/api/replays/:id/recap` | Body `{ "provider"?: "anthropic", "model"?: "..." }`. Writes and saves an AI recap. |
| POST | `/api/replays/:id/meta` | Body any of `{ "rating": -1\|0\|1, "favorite": true, "tags": ["classic"] }` |

## Stats

| Method | Path | Notes |
|---|---|---|
| GET | `/api/stats/overview?game=` | Games, tokens, cost, and per-game counts, average length and drama |
| GET | `/api/stats/leaderboard?by=model\|provider\|personality\|team\|role&game=` | Rows `{ key, games, wins, winRate, low, high }` (95% Wilson range) |
| GET | `/api/stats/balance?game=` | Team win rates and per-tag breakdowns with `flagged` setups |

## Content

| Method | Path | Notes |
|---|---|---|
| GET | `/api/personalities` | Built-in and custom (`builtIn` flag) |
| POST | `/api/personalities` | `{ id, name, description, traits: { style, questioning, answering, suspicion, decisions } }` |
| DELETE | `/api/personalities/:id` | Custom only |
| GET | `/api/content/spyfall/locations` | `{ builtIn, custom }` |
| POST | `/api/content/spyfall/locations` | One `{ location, roles }` or an array. All-or-nothing validation. |
| DELETE | `/api/content/spyfall/locations/:name` | Custom only |
| POST | `/api/content/spyfall/locations/draft` | `{ theme, count, provider? }` → drafted packs to review (not saved) |
| GET | `/api/content/spyfall/locations/export` | Custom locations as a JSON download |

## Voices

Voices are generated only when requested and cached on disk, so a line voiced once is free afterwards. There are two providers: `qwen` (Qwen3-TTS through the local voice server in `tts-server/`) and `elevenlabs`. A request can name one; otherwise the server's default (`VOICE_PROVIDER`, else `qwen`) answers. `POST /api/sessions` takes `voiceProvider` too, so seats get that provider's voices. Details: [EVENTS.md](EVENTS.md#voices).

| Method | Path | Notes |
|---|---|---|
| GET | `/api/voices` | `{ provider, providers: { qwen, elevenlabs } }`, each `{ label, available, reason?, billed, model, pool, narrator, voices }`. A provider that can't make new clips (no key, or the voice server isn't running) has `available: false` and a `reason`; cached clips still play. |
| POST | `/api/voice/status` | `{ provider?, lines: [{ text, voice?, seat?, narrator?, tone?, delivery?, aside? }] }` (up to 5000) → `{ provider, label, billed, available, reason?, lines: [{ cached, characters }] }`: which lines are voiced already. Only checks the cache, so it's free and quick; replays use it to show and preload voices. |
| POST | `/api/voice/line` | `{ text, voice?, seat?, tone?, delivery?, narrator?, aside?, provider? }` → clip `{ id, url, voice, durationMs, words: [{ text, startMs, endMs }], direction?, cached }` (`cached`: it was voiced before). `voice` is the seat's stored voice and `seat` its index; a voice from the other provider maps to that seat's voice in this provider's pool. `narrator: true` uses the narrator's voice; `aside: true` voices a player's thought, quietly. Returns 503 when the provider can't make new clips. |
| GET | `/api/voice/:clipId.mp3` / `.json` | The audio, or its timing data |
| GET | `/api/replays/:id/voice?provider=` | `{ provider, label, billed, available, reason?, manifest, estimate: { lines, characters, cached, uncachedCharacters } }` |
| POST | `/api/replays/:id/voice` | `{ provider? }`: voice every spoken line of a replay and save the manifest on the record |
| POST | `/api/voices/design` | `{ description, text? }` → `{ draft, audio (base64 MP3), durationMs, text }`: a new voice to audition (Qwen3-TTS; every call makes a different voice) |
| POST | `/api/voices/custom` | `{ id, name, draft }` keeps a designed voice; `{ id, name, audio (base64 WAV/FLAC/OGG/MP3), transcript? }` clones a recording. `id` is 2-32 lowercase letters, digits or underscores |
| DELETE | `/api/voices/custom/:id` | Delete a custom voice |
