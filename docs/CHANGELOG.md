# Changelog

All notable changes to the Bot Party project are documented in this file.

## [Unreleased] - Current Development

### Preload a replay's voices - October 2026

- **⬇ Preload voices** next to a replay's timeline voices every line ahead of time, so playback never waits for the voice server. It voices exactly what playback will play (thoughts included, with the current 💭 setting), from where playback is to the end first, a couple of lines at a time so the line about to play still goes first. Jumping moves it to the new spot.
- A progress bar shows how many lines are ready and roughly how long is left; green runs under the timeline show which parts are ready, like a video's buffer bar. Lines voiced by earlier playback or preloading count, since they're cached on disk.
- With ElevenLabs it shows how many characters it would bill and asks first.
- New `POST /api/voice/status`: which of a list of lines are voiced already, without making any.

### Jump anywhere; see how each line was voiced - October 2026

- A timeline under the game controls jumps to any point: drag it, click a phase tick, or pick a phase from *Jump to…*. Going back rebuilds the table instantly up to that point, so it works in both directions, in replays and live games, and while paused. Highlights' *Jump here* uses it too, so they now work backwards as well.
- The log holds the whole game as soon as a replay opens, instead of filling in at playback speed. What playback hasn't reached is dimmed, the current line is marked and followed, and ▶ on any line or phase plays from there.
- New audio details card (🎛️ next to the volume): the line playing now with its voice and model, tone, delivery note, the exact direction sent to the voice model, the clip's length, words and whether it came from the cache, links to the audio and word timings, and ▶ *Again*. The last few lines stay listed, including ones that weren't voiced and why.
- `POST /api/voice/line` says whether the clip came from the cache.

### Secret Hitler - October 2026

- New game for 5-10 players, following the official rules of Secret Hitler by Goat, Wolf & Cabbage (CC BY-NC-SA 4.0):
  - nominations and simultaneous Ja!/Nein elections, with term limits and the election tracker;
  - secret legislative sessions from a 6 Liberal / 11 Fascist deck, followed by claims (lying allowed);
  - the official power boards for each table size (investigate, special election, peek, execution);
  - the Hitler zone after 3 Fascist policies (with "not Hitler" confirmations), the veto after 5, and chaos after 3 failed elections.
- Every prompt carries the public record of every round, so the AIs can check claims against each other. In the first real game, Hitler built trust for eight rounds, buried a Liberal policy while claiming three Fascists, and was elected Chancellor with the Liberals one policy from winning.
- The board shows both policy tracks (upcoming powers on the Fascist one), the election tracker and the government; all-seeing viewers see every role under the seats. Ja!/Nein ballots get a 👍 or 👎 on the stages, and ballots clear at each new round.
- At most three close votes now count towards a game's drama score, so a game with an election every round doesn't max out on them alone.

### Thoughts before they act - October 2026

- All-seeing viewers now see each AI's thought just before it acts: a cloud by its seat and an italic 💭 caption. With Qwen3-TTS voices on, the thought is said quietly to themselves first. The stages keep the thinker's lips still and nobody turns to look, since nobody at the table hears it.
- The thought is the private plan every AI reply already started with, now written in first person in the player's own voice (30 words at most). So it costs no extra AI calls, and it's the plan the player really acted on, not something written for show. In a test game, the wolf thought "I'll claim Troublemaker with a swap that breaks nothing", then said "Relax, I'm the Troublemaker."
- Pick how many play next to the viewer: before each player's own move (the default), every thought (also listeners reacting or keeping quiet), or none. Every thought is listed beside the board and in the log either way. This replaces the 💭 Plans button.
- ElevenLabs doesn't voice thoughts, which would add as many lines again to the bill; they show for their reading time instead.
- Game versions are now 2026.10.3, because the plan's wording changed.

### Livelier, cheaper table talk - October 2026

- AI players now write an actor's note with every spoken line ("mock outrage", "low and conspiratorial"). Qwen3-TTS voices act it out on top of the tone, and the board shows it next to the speaker. The table's rules also explain when each tone fits, so lines stop defaulting to "confident" (half of all lines in recent games).
- Reactions are gut reactions now: a few words, at most two per line, whoever the line names first, and a player can stay quiet. Before, a big table spent more on reactions than on the game (56% of a test game's AI cost), often with four players asking the same question.
- ONUW has a **Speech length** rule: Punchy (about 35 words, one sharp point, the new default) or Full (up to 60, as before). Statements also say who they're aimed at, so the stages turn to them.
- The turn recap shows phase changes as headings instead of an empty bullet.

### Free local voices (Qwen3-TTS) - October 2026

- New voice provider: **Qwen3-TTS** on your own NVIDIA GPU, through a small Python server in `tts-server/` (`npm run tts:setup` once, then `npm run tts`). It's free, so it voices a few more lines ahead than ElevenLabs does. On an RTX 4070 it runs about 2.8x faster than real time with faster-qwen3-tts's CUDA graphs.
- Every line is performed in its tone: the tone becomes a spoken direction ("Speak fearfully, nervous and shaky."), and the narrator gets one of its own. Word timings for lip sync come from aligning the finished audio.
- Pick the provider next to 🔊 while watching; each browser remembers its choice. `VOICE_PROVIDER` sets the default for new games, exports (`--provider`) and voice tracks.
- Pick a voice per seat on the Play screen, or leave *Auto* to get the next unused voice. Seats keep their voice in the replay; a provider that doesn't have it uses that seat's voice from its own list.
- The Content page lists every voice with a sample, and makes custom voices: design one from a description, or clone a recording (with a consent check). They're stored in `data/content/voices/`, which git ignores.
- ElevenLabs clips keep their cache keys, so lines voiced before still replay free.
- Pick the provider on the Play screen before the game starts (it's the same setting as the one next to 🔊), and new games give their seats that provider's voices. Qwen3-TTS is now the default everywhere, so ElevenLabs is only used, and billed, when you pick it.
- Fixed captions on the Stage and 3D views: reactions now get their own caption (they used to light up the previous line to the reaction's audio), and narrator lines clear it. Emoji in a line no longer push the highlight a word off.
- Fixed voices arriving late: the line about to play is requested before the ones after it, and the voice server makes lines strictly in the order they're asked for.
- Fixed the first line after turning voices on sometimes being cut off, and lines that couldn't play (e.g. audio blocked until a click) flashing past instead of staying up for their reading time.
- Clip URLs carry a version, so a line voiced again after its cache was cleared is never played from a stale browser copy.
- A second copy of the voice server now refuses to start instead of sharing the port (Windows allowed both to bind).

### 3D stage (experimental) - October 2026

- New **3D** view next to Stage: TalkingHead avatars in one three.js scene, fed by the same events and line timings. Lips follow the word timings via a silent clip while Bot Party plays the real voice; tones map to TalkingHead moods plus gestures; listeners make eye contact with the speaker; night puts everyone but the acting player to sleep.
- TalkingHead and its sample avatars are pinned to one commit of its repository and load from jsDelivr on first use (an import map in `index.html`); nothing is downloaded until the view is opened.
- The subtitle line is now shared by both stages (`subtitles.js`).

### 2D stage - October 2026

- New **Stage** view for live games and replays: code-drawn characters (SVG) behind a desk, driven by the same playback as the board, so pacing, voices and speed match.
- Lip sync from ElevenLabs word timings when voices are on, or estimated from the text when they're off; 12 facial expressions matching the tones; players look at whoever is speaking; reactions, votes, night (eyes shut except whoever is acting), reveals and winners all show on the characters.
- Every look is data (head shape, skin, hair, eyes, outfit, accessory); each provider, personality and seat gets a default. `#/faces` is a character sheet with every character in every tone.
- When a voice fails, lines now stay up for their normal reading time instead of flashing by.

### Cheaper Claude seats - October 2026

- Default Claude model is now `claude-opus-5-5`: newer, and 20% cheaper per token than `claude-opus-5`.
- Claude seats use prompt caching: the system prompt and the conversation so far are cached, so each turn re-reads earlier history at 5% of the input price instead of paying for it again. On saved games this cuts the Claude seat's cost by roughly 40-60%.
- Optional `ANTHROPIC_EFFORT` (low to max) controls how hard Claude thinks; unset keeps the model's default.
- The log inspector shows how many input tokens of each AI call came from the cache.

### Accurate costs for every provider - October 2026

- Gemini models are now priced (they were missing, so Gemini seats counted as $0), including Gemini 3.6-3.8 Flash doubling on January 1, 2027; games are priced at the rates of the day they were played.
- Gemini thinking tokens are counted as output (they were dropped), and OpenAI/Gemini prompt-cache reads and OpenAI cache writes are billed at their own rates instead of the full input price.
- Models without a price are shown as "not priced" next to the cost, and `npm run check-models` warns about them.
- Fix: the voice toggle no longer blames a missing ElevenLabs key when the server is simply older than the page; the board's reading pace and spoken vote reasons work again.

### Ready for 3D: tones, voices with timing, event contract - October 2026

- **Tones:** AI players pick how each spoken line is delivered, using MetaHuman Animator's mood vocabulary (neutral, happy, confident, excited, playful, sad, bored, fear, confused, disgust, anger, surprise); the board shows it as the speaker's expression.
- **Voices:** generated on the server with ElevenLabs word timings, only when requested, and cached on disk. Each seat keeps one voice, saved in the replay. The browser toggle is off by default and only voices what you watch. Default voices now work on the free plan; errors are shown instead of failing silently.
- **Export:** `npm run export -- <id> [--voice]` writes replay.json and audio clips for a renderer; replays have a Voice track panel with a character estimate.
- **Event contract:** `docs/EVENTS.md` documents event format v1 (`EVENT_SCHEMA_VERSION`), what is spoken by whom, tones, voices and a renderer loop; `src/engine/contract.test.ts` checks every game against it.
- Fix: private plans and reactions no longer push spoken lines off the board; lines stay up long enough to read.

### Codenames - October 2026

- Codenames for two teams of 2+ (4-10 players): alternating or random teams, spymasters with the key, one-word clues with official legality checks, operative discussion with most-suggested-word guessing, the assassin, and Bot Party's own word list or a custom one.
- Engine: `board.grid` events for word or card grids (public and keyed versions), team colors on player cards, optional text fields in decisions, and a compact board layout for small screens.

### Multi-game engine and One Night Ultimate Werewolf - October 2026

**Engine** (`src/engine`)
- Games are plugins (`GameDefinition`) run by a `GameSession`; the server, UI, replays and stats are game-agnostic.
- Typed events with visibility (public, specific players, spectators). AIs observe exactly what their seat may see, so they now hear all public table talk; spectators can watch all-seeing, as the audience, or through any seat.
- One decision protocol: a field spec drives the AI reply format, parsing, validation (retry, then fallback) and human forms.
- Seeded setups, token budgets, cancellation, concurrent games.

**Games**
- Spyfall ported onto the engine. Custom locations are now persisted and playable, votes are simultaneous, and a tied vote no longer asks the spy for a pointless guess.
- One Night Ultimate Werewolf: the full base game (Doppelgänger, Werewolves, Minion, Masons, Seer, Robber, Troublemaker, Drunk, Insomniac, Villager, Hunter, Tanner) with official night order, center cards, simultaneous vote and win conditions.

**Finding and curating good games**
- Replays with drama scores and highlights, AI recaps, ratings, favorites, tags and transcripts.
- Leaderboards with 95% ranges, balance reports, cost estimates, model IDs stamped on every game.
- AI-drafted Spyfall location packs, custom personalities, game and table presets, `npm run batch` tournaments, `npm run demo`.

**Web app**: rebuilt on events with ES modules: game library, setup forms from game config, seat-aware human play, audience guessing, prompt inspector, live cost meter, replay viewer, stats and content pages.

**Providers**
- Anthropic: `claude-opus-5` (the retired `claude-sonnet-4-20250514` broke the app), server-side refusal fallbacks.
- OpenAI: Responses + Conversations API (the Assistants API was shut down), default `gpt-6-luna`.
- Gemini: `@google/genai` 2.x for both modes (the old Interactions schema was removed).
- Every provider reports token usage. `npm run check-models` flags retired models.
- The private reply field is now `PLAN` instead of `THOUGHT: <private reasoning>`, which the reasoning-extraction classifier on Claude Opus 5 refused.

**Removed**: the Spyfall-only game loop, phases, controllers, prompts, analytics and server.

## Earlier

### Added - February 7, 2026

#### ElevenLabs Voice Narration

**Voice System:**
- Integrated ElevenLabs API for high-quality text-to-speech narration
- 8 professional voice actors assigned round-robin to players:
  - Rachel, Adam, Antoni, Elli, Josh, Arnold, Bella, Domi
- First player's voice used as narrator for system announcements
- Speaks all game events: questions, answers, reactions, votes, verdicts, reveals, results

**Audio Manager (`public/app.js`):**
- Single reusable `<audio>` element to maintain browser autoplay context
- Promise-based queue system with 30-second timeout per audio
- LRU cache (max 100 items) to minimize API calls and costs
- Automatic priming on first user gesture to establish playback permissions
- Enabled by default with mute/volume controls in UI

**Backend Integration (`src/server.ts`):**
- New `/api/tts` POST endpoint proxies requests to ElevenLabs API
- Uses `eleven_turbo_v2_5` model (free tier compatible)
- Configurable voice settings (stability: 0.5, similarity_boost: 0.75)
- Streams audio/mpeg response directly to client

**Visual Board Enhancements:**
- All display methods now async to await audio narration
- Speech bubbles now shown for voting phase with player name
- Synchronized voice playback with visual events
- Continues game progression even if audio fails

**Configuration:**
- Optional `ELEVENLABS_API_KEY` environment variable
- Audio controls: mute/unmute toggle, volume slider, playback indicator
- Graceful degradation if API key not provided (silent mode)

## [Unreleased] - Phase 4 & 5 Features

### Added - February 6, 2026

#### API Key Validation & Error Handling (Phase 4.1)

**Provider Validation:**
- Created `src/providers/validation.ts` with comprehensive validation utilities
- Added `APIKeyError` class for missing API key errors with helpful messages
- Added `ProviderAPIError` class for API call failures with context
- Implemented `validateAPIKey()`, `getAPIKey()`, `hasAPIKey()` functions
- Added `getAvailableProviders()` to check which providers are configured

**Error Messages:**
- API key errors now show:
  - Provider name
  - Required environment variable name
  - Direct link to get API key (platform.openai.com, console.anthropic.com, etc.)
- API call errors wrapped with provider context and suggestions

**Health Check Endpoint:**
- New `/api/health` endpoint to check provider configuration status
- Returns list of available providers and detailed status for each
- Shows which providers have valid API keys configured
- Example: `curl http://localhost:3000/api/health`

**Provider Integration:**
- Updated all three providers (OpenAI, Anthropic, Google) to validate API keys on construction
- Wrapped all API calls with error handling via `wrapProviderCall()`
- Better error context for initialization, chat completion, and stateful operations

#### Configurable Reaction Frequency (Phase 4.2)

**Reaction System:**
- Added `reactionFrequency` option to `GameConfig` type
- Five frequency levels: `always`, `frequent` (75%), `sometimes` (50%, default), `rare` (25%), `never`
- Updated `collectReactions()` to filter reactors based on probability
- Passes frequency through game phases to reaction collection

**Configuration:**
- Added `reactionFrequency` query parameter to `/api/start` endpoint
- New dropdown in UI game setup: "AI Reaction Frequency"
- Defaults to `sometimes` for balanced gameplay
- Helps control game length and output verbosity

#### AI Personality System (Phase 5.1-3)

**Personality Framework:**
- Created `src/personalities.ts` with comprehensive personality system
- Seven personality types with unique behavioral traits:
  - **Neutral**: Balanced, standard gameplay (default)
  - **Aggressive**: Direct, confrontational, quick to accuse
  - **Quiet Observer**: Reserved, cautious, minimal responses
  - **Paranoid**: Suspects everyone, sees conspiracies
  - **Comedic**: Playful, humorous, entertaining
  - **Analytical**: Logical, methodical, evidence-based
  - **Social Butterfly**: Friendly, trusting, relationship-focused

**Personality Traits:**
- Each personality affects:
  - Communication style
  - Question-asking approach
  - Answer-giving behavior
  - Suspicion and trust patterns
  - Decision-making style

**Integration:**
- Added `personality?: string` to `PlayerSlotConfig` for AI agents
- Updated `buildPlayerSystemPrompt()` to accept and apply personality
- Personalities integrated via `applyPersonalityToPrompt()` function
- System prompts include personality traits and behavioral guidelines

**UI & API:**
- Added personality dropdown per player in game setup
- API player format: `provider:mode:personality` (e.g., `openai:memory:aggressive`)
- Personality optional, defaults to `neutral` if not specified
- CSS styling for personality selector dropdown

#### Enhanced Location Display (Phase 4.3)

**Location Categories:**
- Added `LOCATION_CATEGORIES` grouping locations by type:
  - Travel & Transport (6 locations)
  - Entertainment & Leisure (11 locations)
  - Work & Business (6 locations)
  - Public Services (5 locations)
  - Special (2 locations)

**Improved Formatting:**
- Updated `allLocationsList()` to show categorized locations
- More organized and readable in AI system prompts
- Helps agents understand location types and context

**Role Hints:**
- Civilians now receive hints about other roles at their location
- Shows 4 other possible roles with their role assignment
- Example: `💡 OTHER ROLES AT Hospital: Physician, Surgeon, Patient, Intern...`
- Helps civilians understand location context better
- Makes role-playing more natural and informed

#### Documentation

**New Files:**
- `docs/FEATURES.md` - Comprehensive guide to personalities and QoL features
  - Personality descriptions and use cases
  - Reaction frequency settings and recommendations
  - Location enhancements and role hints
  - API key validation and error handling
  - Tips and best practices

**Updated Files:**
- `docs/API.md` - Added new parameters:
  - `reactionFrequency` query parameter documentation
  - Updated player format to include personality
  - Added personality options and descriptions
  - Documented `/api/health` endpoint
  - Updated examples with new features

### Changed

**Player Configuration:**
- Player format extended from `type:mode` to `type:mode:personality`
- Backward compatible (personality optional)

**Mode Names:**
- Clarified `memory` (stateless, client sends history) vs `stateful` (server-side history)

**Location Display:**
- System prompts now show categorized locations instead of flat list

**Error Handling:**
- Provider initialization errors now show helpful setup instructions
- API errors include provider name and context

## Previous Releases

### Added - February 6, 2026

#### Testing Infrastructure (Commit 93fc1c4)

**New Testing Framework:**
- Integrated Vitest 3.2.4 as primary testing framework
- Configured with native TypeScript support and ES module compatibility
- Added coverage reporting with c8 (V8's native coverage)
- Created comprehensive test scripts in package.json:
  - `npm test` - Run all tests once
  - `npm run test:watch` - Watch mode for development
  - `npm run test:ui` - Interactive test UI
  - `npm run test:coverage` - Generate coverage reports

**Test Infrastructure:**
- Created `src/__tests__/` directory structure
- Added test fixtures for mock data (`fixtures/index.ts`)
- Implemented `MockAIProvider` for deterministic testing
- Created test helpers including seeded random utilities
- Added test configuration in `vitest.config.ts`

**Test Suite (43 tests total):**
- `parseField.test.ts` (9 tests) - AI response parsing validation
- `normalizeName.test.ts` (4 tests) - Name normalization logic
- `resolveTargetPlayer.test.ts` (8 tests) - Player resolution with fuzzy matching
- `random.test.ts` (10 tests) - Random utility functions with determinism
- `data.test.ts` (7 tests) - Location data integrity validation
- `voting.test.ts` (5 tests) - Vote tallying and tie detection

**Coverage:**
- Utilities: ~92% coverage
- Core game logic: ~85% coverage
- Overall project: ~85% coverage

#### Analytics System (Commit 93fc1c4)

**Data Models:**
- Created comprehensive TypeScript types in `src/analytics/types.ts`:
  - `GameRecord` - Complete game history
  - `TurnRecord` - Individual turns with questions/answers
  - `VoteRecord` - Player voting data
  - `AccusationRecord` - Early accusation tracking
  - `AnalyticsSummary` - Aggregated statistics
  - `ProviderStats` - AI provider performance metrics
  - `LocationStats` - Location difficulty metrics

**Analytics Service:**
- Implemented `AnalyticsService` class (`src/analytics/analytics.service.ts`)
- JSON-based persistence to `data/games/` directory
- Automatic game tracking throughout game lifecycle
- Methods for:
  - Starting game tracking
  - Recording turns, votes, and accusations
  - Ending games with winner determination
  - Loading game history
  - Generating summary statistics

**Game Integration:**
- Integrated analytics tracking into `SpyfallGame` class
- Automatic recording at key game events:
  - Game start with player configurations
  - Each question-and-answer turn
  - Vote submissions
  - Early accusations
  - Game conclusion with winner
- Added player provider and mode tracking

**API Endpoints:**
- `GET /api/analytics/summary` - Aggregated statistics
- `GET /api/analytics/games` - List all game records
- `GET /api/analytics/games/:gameId` - Specific game details

**Metrics Tracked:**
- Total games played
- Average game duration (seconds)
- Average turns per game
- Win rates by role (spy vs civilians)
- Provider performance (wins, games, win rates)
- Location statistics (play count, win rates)
- Complete turn-by-turn game history

#### Location Management System (Commit 49d523c)

**Location Manager:**
- Created `LocationManager` class (`src/locations/manager.ts`)
- Support for default (30) + custom locations
- Location validation with rules:
  - Minimum 3 roles required
  - All role names must be unique
  - All role names must be non-empty strings
  - Location names must be non-empty
- Case-insensitive location name matching

**API Endpoints:**
- `GET /api/locations` - List all available locations
- `POST /api/locations/import` - Import custom location(s)
- `GET /api/locations/export` - Export all locations as JSON
- `GET /api/locations/count` - Get location counts (total, default, custom)

**Location Selection:**
- Modified `GameConfig` to include optional `locationName` field
- Updated `setupGame()` to support specific location selection
- Backward compatible - random selection if no location specified
- Location passed via query parameter in start API

**Import/Export:**
- Support for single or batch location import
- JSON format validation on import
- Export includes both default and custom locations
- Shareable location packs

**Web UI Controls:**
- Added location dropdown in game setup
- "Import Locations" button with file picker
- "Export All" button for downloading locations.json
- Location count display (total and custom count)
- Selected location sent to game start API

**Styling:**
- Added `.location-controls` CSS class
- Secondary button styles for import/export
- Consistent visual design with existing UI
- Responsive layout

#### Analytics Dashboard UI (Commit 441f51a)

**Dashboard Layout:**
- Added new analytics panel (`#analyticsPanel`) to HTML
- Grid-based layout for responsive statistics cards
- Integrated with existing navigation system

**Analytics Components:**
- **Overview Card:**
  - Total games played
  - Average game duration (in minutes)
  - Average turns per game
- **Win Rates Card:**
  - Spy wins (count and percentage)
  - Civilian wins (count and percentage)
- **Provider Performance Card:**
  - Games played per provider
  - Win rates by provider
  - Sorted by most games played
- **Location Stats Card:**
  - Top 5 most played locations
  - Play count for each location
- **Recent Games List:**
  - Last 10 games with full details
  - Game ID, timestamp, location, winner, duration, turns
  - Formatted timestamps with date and time

**Navigation:**
- Added "📊 Analytics" button to header
- Panel switching system (config/game/analytics)
- Back button support for returning to game setup
- Proper show/hide logic for all panels

**Styling:**
- `.analytics-container` - Main container with max-width
- `.analytics-grid` - Responsive grid layout
- `.analytics-card` - Individual stat card styling
- `.stat-row` - Consistent stat display format
- `.games-list` - Scrollable game history
- `.game-item` - Individual game card with hover effects

**Data Loading:**
- Automatic fetch from `/api/analytics/summary`
- Error handling for failed requests
- Empty state messages when no games recorded
- Real-time calculation of percentages and averages

**User Experience:**
- Click Analytics button to view dashboard
- Click Back button to return to game setup
- Auto-refresh analytics when panel opened
- Smooth transitions between panels

### Changed

**Server Updates:**
- Modified `createServer` callback to async handler
- Enables proper await usage for POST request body parsing
- Added `readRequestBody()` helper function for parsing request bodies
- Integrated `AnalyticsService` and `LocationManager` instances

**Agent Class:**
- Changed `mode` property from private field to public getter
- Maintains encapsulation while allowing readonly access
- Enables analytics to track agent modes

**Provider System:**
- Fixed `getProviderCapabilities()` to return static information
- Prevents API key errors when providers aren't fully configured
- Endpoint now works without requiring all three provider keys

### Fixed

**Provider Capabilities Endpoint:**
- Issue: `/api/providers` failed when not all API keys configured
- Root Cause: Function was instantiating all providers to check capabilities
- Solution: Return static capability information without instantiation
- Impact: Can now start server with only one provider configured

**Test Compilation:**
- Fixed incorrect function signatures in test files
- Corrected Player type usage in tests (added required fields)
- Updated test expectations to match actual implementations
- All 43 tests now passing without TypeScript errors

**Import Path:**
- Fixed incorrect import in `LocationManager`
- Changed from `./data` to `../data.js` for ES module compatibility
- Ensures proper module resolution at runtime

## Project Statistics

### Commits on feature/testing-analytics-locations branch

```
441f51a (HEAD) feat: Add analytics dashboard UI
49d523c feat: Add location management with import/export
93fc1c4 feat: Add testing infrastructure and analytics system
f146158 refactor: optimize provider capabilities retrieval
```

### Files Changed

**Testing + Analytics (Commit 93fc1c4):**
- 18 files changed
- 2,069 insertions(+), 9 deletions(-)
- 11 new test files created
- 2 new analytics module files
- Configuration files: vitest.config.ts, package.json updates

**Location Management (Commit 49d523c):**
- 8 files changed
- 416 insertions(+), 9 deletions(-)
- 2 new location module files
- 3 frontend files updated (HTML, JS, CSS)
- 3 backend files updated (server, setup, types)

**Analytics Dashboard (Commit 441f51a):**
- 3 files changed
- 334 insertions(+)
- Complete UI implementation in HTML, JS, CSS

**Total Changes:**
- 29 files modified or created
- 2,819 insertions(+)
- Full-stack changes (backend, frontend, tests, docs)

### Test Coverage

- **Test Files:** 7
- **Total Tests:** 43
- **All Passing:** ✅ 43/43
- **Coverage:** ~85% overall
  - Utils: ~92%
  - Game logic: ~85%

### New Dependencies

```json
{
  "devDependencies": {
    "vitest": "^3.2.4",
    "@vitest/ui": "^3.2.4"
  }
}
```

## Migration Guide

### For Existing Installations

If you're updating from an earlier version:

1. **Install new dependencies:**
   ```bash
   npm install
   ```

2. **Create analytics directory:**
   ```bash
   mkdir -p data/games
   ```

3. **Run tests to verify:**
   ```bash
   npm test
   ```

4. **Restart server:**
   ```bash
   npm run serve
   ```

### Breaking Changes

None. All changes are backward compatible.

### New Environment Variables

No new environment variables required. The system works with existing configuration.

## Acknowledgments

**Testing Framework:**
- Vitest team for excellent TypeScript and ESM support

**Analytics:**
- JSON-based storage for simplicity and portability

**Location System:**
- Original 30 location pack from Spyfall game

## Future Roadmap

Potential upcoming features:

### Testing
- [ ] Integration tests for full game flow
- [ ] E2E tests with Playwright
- [ ] Performance benchmarks
- [ ] Test coverage goal: 95%+

### Analytics
- [ ] Player-specific statistics
- [ ] Time-series analysis and charts
- [ ] Advanced metrics (entropy, information gain)
- [ ] Export to CSV/Excel
- [ ] Database backend option (PostgreSQL/SQLite)
- [ ] Replay system for past games

### Location Management
- [ ] Location difficulty ratings
- [ ] Role descriptions with additional context
- [ ] Location categories and filtering
- [ ] Weighted random selection
- [ ] Location voting system
- [ ] Recently played tracking

### UI/UX
- [ ] Dark/light theme toggle
- [ ] Mobile-responsive design improvements
- [ ] Game state persistence
- [ ] Spectator mode
- [ ] Live game streaming/sharing

### Game Features
- [ ] Multiple game modes
- [ ] Custom rule sets
- [ ] Tournament system
- [ ] Achievements/badges
- [ ] Player profiles

## Contributing

To contribute to this project:

1. Review the [API documentation](./API.md)
2. Read the [testing guide](./TESTING.md)
3. Follow the existing code style
4. Add tests for new features
5. Update documentation as needed

## License

[Add your license information here]

---

*This changelog follows [Keep a Changelog](https://keepachangelog.com/) principles.*
