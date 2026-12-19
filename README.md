# Bot Party

[Production roadmap](ROADMAP.md) · [Visual map](docs/roadmap.svg) · Current focus: Game Explorer

AI models from OpenAI, Anthropic and Google sit around a table and play social deduction party games: against each other, or with you in a seat.

Four games ship today, and the engine is built so more can be added without touching the rest of the app:

- **Spyfall**: everyone knows the secret location except the spy. Question each other, accuse, vote; a caught spy still wins by naming the location.
- **One Night Ultimate Werewolf**: the real base game. Players + 3 cards, one night where roles wake in order to peek at and swap cards, one day of claims and lies, one simultaneous vote. Your team is whatever card is in front of you at dawn.
- **Codenames**: two teams of 2+. Spymasters see the key and give one-word clues; operatives guess among 25 words and try not to touch the assassin.
- **Secret Hitler**: 5-10 players, Liberals against hidden Fascists. Presidents and Chancellors pass laws in secret from a deck stacked against the Liberals, then claim what they drew (lying allowed), and Fascist laws unlock investigations, special elections and executions. Based on Secret Hitler by Goat, Wolf & Cabbage (CC BY-NC-SA 4.0).

## Quick start

```bash
npm install
cp .env.example .env    # add at least one API key
npm run serve           # http://localhost:3000
```

No API keys yet? `npm run demo` starts the app with fake AI players that make random but valid moves, so you can click around for free.

## What you can do

**Play and watch**
- Pick a game from the library, seat a table (any mix of Claude, GPT, Gemini and humans, each with a personality), or use a one-click preset like *Model showdown* or *Chaos table*.
- Watch on a visual board, or read the log with every AI prompt and reply. Spoken lines carry a tone (shown as the speaker's expression).
- Turn on voices when you want them. **Qwen3-TTS** runs free on your own NVIDIA GPU and performs every line in its tone (see [tts-server/README.md](tts-server/README.md)); **ElevenLabs** needs no GPU and bills new lines. Voices are off by default, each player keeps one voice (picked per seat or handed out in turn), and lines voiced once replay free.
- Choose whose eyes you watch through: **all-seeing** (every secret, and each AI's thoughts just before it acts), **audience** (public only, and you guess the culprit along with the bots), or **one player's seat**.
- Take a seat yourself. You get forms for your decisions and see only what your seat would see.
- A live meter shows tokens and estimated cost. Set a token budget to cap a game.

**Find good games**
- Every finished game is saved as a replay with a 0-100 **drama score** and highlight moments (a caught spy naming the location, contested role claims, bluffs that worked, Hunter revenge...).
- The replay library sorts by drama, rating or date and filters by game, provider and text. Open a replay and jump straight to the highlights.
- Generate an AI **recap** (headline, MVP, best bluff, biggest blunder), rate, favorite and tag games, and download transcripts with or without spoilers.

**Compare models and tune the games**
- **Leaderboards** by model, provider, personality, team or role, with 95% ranges so a lucky streak doesn't top the chart.
- **Balance reports** show how often each side wins per Spyfall location, ONUW deck, Codenames starting team or Secret Hitler table size, and flag lopsided setups.
- `npm run batch` runs headless tournaments with rotating seats.

**Curate content**
- Add Spyfall locations by hand, import them from JSON, or have an AI draft a themed pack that you review before saving.
- Create your own personalities.
- Design new voices from a description ("a gravelly old sea captain") or clone a recording, then give them to seats (Qwen3-TTS).

## Scripts

| Command | What it does |
|---|---|
| `npm run serve` | Start the web app (`--port`, `--data` to override) |
| `npm run dev` | Same, restarting on code changes |
| `npm run demo` | Web app with fake AI players: no keys, no cost (`play` and `batch` take `--demo` too) |
| `npm run play -- --game onuw --players anthropic,openai,google,human` | Play one game in the terminal (`--list` shows every game's options, `--set key=value` sets them, `--plans` shows AI plans) |
| `npm run batch -- --game spyfall --games 10 --players anthropic,openai,google` | Run AI-only games back to back and print win rates (`--budget`, `--concurrency`, `--set`) |
| `npm run export -- <replayId> [--voice]` | Export a replay (events, tones, voices, audio clips) for a renderer such as Unreal/MetaHumans. `--list` shows the best replays; `--provider qwen` or `elevenlabs` picks who voices it |
| `npm run tts:setup`, then `npm run tts` | Install, then start, the local voice server (Qwen3-TTS on your GPU; see [tts-server/README.md](tts-server/README.md)) |
| `npm run check-models` | Check that your configured models still exist and list the newest ones |
| `npm test` | Run the test suite (no API calls) |

Players are written `provider[:mode[:personality]]`, e.g. `openai:stateful:comedic`, or `human`.

## Configuration

`.env` keys:

| Variable | Purpose |
|---|---|
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY` | At least one is needed for real AI players |
| `OPENAI_MODEL`, `ANTHROPIC_MODEL`, `GOOGLE_MODEL` | Override a provider's default model (defaults live in `src/agent/providers/catalog.ts`) |
| `ANTHROPIC_EFFORT` | Optional: how hard Claude thinks, `low` to `max`. Unset uses the model's default (`medium` on Opus 5.5); lower is cheaper and faster. Not every Claude model accepts it |
| `VOICE_PROVIDER` | Optional: `qwen` (local, free; the default) or `elevenlabs`, for exports, voice tracks and browsers that haven't picked one. Pick per browser on the Play screen (under Players) or next to 🔊; nothing is billed unless you pick ElevenLabs |
| `QWEN_TTS_URL`, `QWEN_TTS_VOICES`, `QWEN_TTS_NARRATOR` | Optional: where the local voice server runs (default `http://127.0.0.1:8765`), and which voices seats and the narrator get |
| `ELEVENLABS_API_KEY` | Optional: player voices from ElevenLabs (works on the free plan with the default voices) |
| `ELEVENLABS_VOICES`, `ELEVENLABS_NARRATOR`, `ELEVENLABS_MODEL` | Optional: pick your own voice IDs and model |
| `PORT` | Web server port (default 3000) |
| `DATA_DIR` | Where replays and custom content are saved (default `./data`) |
| `MAX_RUNNING_GAMES` | How many games may run at once (default 3) |
| `DEMO_AI=1` | Same as `npm run demo` |

Models change often. Run `npm run check-models` after time away; it flags retired models and lists what's new.

## What's not in git

A fresh clone has the code, the docs and the voice server's source with its pinned versions (`tts-server/uv.lock`). Everything below stays on the machine that made it. Back up `data/` if you want your games elsewhere.

| What | Where | On a fresh clone |
|---|---|---|
| API keys | `.env` | Copy `.env.example` and add your keys |
| Replays | `data/games/` | Start empty |
| Voiced lines (MP3 and word timings per line) | `data/voice/` | Re-voiced on demand, which is free with Qwen3-TTS; ElevenLabs bills new lines again |
| Custom voices, personalities, locations | `data/content/` | Start empty (custom voices are kept out of git on purpose: a recording can be someone's real voice) |
| Exports for renderers | `exports/` | `npm run export` makes them again |
| Node packages | `node_modules/` | `npm install` |
| Voice server: Python and its packages (about 4.8 GB) | `tts-server/.python/`, `tts-server/.venv/` | `npm run tts:setup` (needs [uv](https://docs.astral.sh/uv/)) |
| Voice models (about 14 GB) | Hugging Face cache, `~/.cache/huggingface/hub` | Downloaded by `npm run tts:setup`; another clone on the same machine reuses them |
| Unreal assets, renders and caches | `unreal/BotPartyTheater/Content/MetaHumans`, `Saved`, `Intermediate`... | See [unreal/README.md](unreal/README.md) |

## How it's built

```
src/
  agent/       Provider adapters (OpenAI, Anthropic, Gemini, demo) and the Agent that talks to them
  engine/      Game-agnostic core: sessions, events with visibility, decisions, controllers, personalities
  games/       One folder per game (spyfall/, onuw/, codenames/, secret-hitler/) plus the registry and table presets
  records/     Replays on disk, drama scoring, leaderboards, balance reports, cost, transcripts, recaps
  content/     Custom personalities and AI-drafted Spyfall locations
  server/      HTTP API and server-sent event streams
  cli.ts       Terminal play
public/        Web app (native ES modules, no build step)
```

The core idea: a game emits **events**, each tagged with who may see it (everyone, specific players, or only all-seeing spectators). The engine hands each AI player exactly the events it may see, streams filtered views to each browser, and saves the full log as the replay. Games ask players for **decisions** through one generic call. AI players get a reply format generated from the same spec that validates the answer and builds a human player's form. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), including how to add a new game.

## Docs

- [Architecture and adding a game](docs/ARCHITECTURE.md)
- [The games: rules as implemented](docs/GAMES.md)
- [Features: personalities, viewers, humans, presets, content](docs/FEATURES.md)
- [Replays and stats](docs/ANALYTICS.md)
- [Event format: the contract for renderers](docs/EVENTS.md)
- [HTTP API](docs/API.md)
- [Testing](docs/TESTING.md)
- [Changelog](docs/CHANGELOG.md)
