# Testing

```bash
npm test                 # everything, no API calls
npm run test:watch
npm run test:coverage
npx tsc --noEmit -p .    # typecheck
```

Tests never call real providers. They use two fakes:

- `MockAIProvider` (`src/__tests__/mocks/provider.mock.ts`) reads the engine's reply format from each prompt and answers it. A `pick(field, options, prompt)` callback steers choices, so a test can force a specific ending, e.g. "every civilian votes for the spy, and the spy guesses wrong".
- `DemoProvider` (`src/agent/providers/demo.provider.ts`) gives random valid answers. Its tests play whole games and assert that no move needed a fallback.

## What's covered

| Area | File | Highlights |
|---|---|---|
| Engine | `src/engine/engine.test.ts` | Reply parsing and validation, retry then fallback, visibility (no AI plans or secrets leak to other players or the audience), observations, simultaneous decisions, web human answers, token budget, cancellation, seeded RNG |
| Spyfall | `src/games/spyfall/spyfall.test.ts` | Full games steered to each ending (caught spy guesses right/wrong, tie, accusation, framed innocent), reactions, seeds, custom locations persisted and playable |
| ONUW | `src/games/onuw/onuw.test.ts` | Every official win condition (Tanner, Minion without wolves, no wolves in play, Hunter chains, ties), decks, night order, roles in the center still called, Robber/Troublemaker/Drunk/Insomniac/Doppelgänger behaviour, night info privacy, highlights |
| Codenames | `src/games/codenames/codenames.test.ts` | The official key, seating and spymasters, clue legality, guess limits, assassin and last-word endings, most-suggested guesses, key privacy |
| Secret Hitler | `src/games/secret-hitler/secret-hitler.test.ts` | Official teams and power boards for 5-10 players, the deck and reshuffles, term limits, games steered to every ending (5 Liberal policies, Hitler elected, Hitler executed, 6 Fascist policies), chaos after 3 failed elections, agreed and refused vetoes, special elections, executions, secrets staying secret, highlights |
| Records | `src/records/records.test.ts` | Legacy conversion, store queries, drama, Wilson ranges, leaderboards, balance, cost, transcripts, recaps |
| Server | `src/server/server.test.ts` | Real HTTP server on a random port: sessions, SSE per viewer, web human flow, cancel, replays, stats, content, static file safety |
| Event contract | `src/engine/contract.test.ts` | Every event of every game (random players, several seeds) matches docs/EVENTS.md |
| Voices | `src/voice/voice.test.ts` | Clip generation and caching against a fake ElevenLabs and a fake local voice server (tone directions, narrator, cache keys), voice tracks across providers, seat voice assignment, the voice API including custom voices, free-tier defaults |
| Providers | `src/agent/providers/*.test.ts` | API key validation, demo games, how each API's token counts (cache, thinking) map onto one usage format, Claude requests (cache breakpoints, a byte-stable prefix between turns, effort) |
| CLI | `src/scripts/args.test.ts` | Argument and seat parsing |

## Trying real models

```bash
npm run play -- --game onuw --players anthropic,openai,google --set dayRounds=1 --set reactionFrequency=never
```

A short 4-player game costs a few cents to a few tens of cents depending on the models. Add `--budget 100000` to cap tokens.
