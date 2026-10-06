# Replays and stats

## Replays

Every finished game is saved to `data/games/<id>.json` as a `GameRecord`:

- `gameType`, `gameVersion` (rules and prompt version), `seed`, `config`
- `seats`: name, provider, **model**, mode and personality, so stats can tell models apart across updates
- `outcome`: winning teams, winners, reason, each player's final role and team (and starting role if it changed), and setup `tags` (e.g. `location`, `deck`)
- `events`: the complete event log, which the replay viewer plays back through the same board as a live game
- `usage`: calls and tokens per player
- `drama`, `recap`, `meta` (rating, favorite, tags)

Records from before the multi-game rewrite (Spyfall only) are converted when read. Their questions, answers, votes and outcome become events, so they show up in the library and stats, marked *legacy*.

Cancelled or crashed games aren't saved.

## Drama score

Each game gets a 0-100 score from its highlight moments, so the library can sort the interesting games to the top.

Every game:
- **Deadlocked / knife-edge vote**: a vote decided by 0 or 1.
- **Underdog win**: the winners were fewer than half the table.
- **Lively table**: lots of reactions.

Spyfall adds: caught spy names the location, risky early guesses, a spy framing an innocent, a spy surviving an accusation.
ONUW adds: Tanner wins, bluffs that worked, contested claims, werewolves caught, Hunter revenge, switched sides overnight, no werewolves at the table, nobody dies.

The replay viewer lists the moments; **Jump here** plays everything up to that moment instantly.

## Recaps

The **Write a recap** button sends the full transcript (with secrets) to a model, Claude by default if you have a key. It returns a headline, a summary, an MVP, the best bluff and the biggest blunder. The recap is saved on the record.

## Transcripts

`/api/replays/<id>/transcript?spoilers=false` gives the game as the table saw it. `spoilers=true&plans=true` adds every secret and each AI's private plan. Both are Markdown.

## Leaderboards

`/api/stats/leaderboard?by=model|provider|personality|team|role&game=...`

Each seat a player filled counts as one game, and a win means that seat was among the winners. Rows show win rate and a **95% Wilson range**, and are ranked by the low end of that range, so 3 wins from 3 games doesn't outrank 30 from 50.

## Balance

`/api/stats/balance?game=...` reports how often each team wins overall and per setup tag (Spyfall location; ONUW deck and wolves in play). A setup is flagged when it has 5+ games and one side wins at least 60 points more often than another, a hint that a location is too easy or a deck lopsided.

## Cost

Token usage comes from each provider's API response, mapped to the same four counts for every provider:

| Count | Anthropic | OpenAI | Gemini |
|---|---|---|---|
| Input (all prompt tokens) | `input_tokens` + cache reads + cache writes | `input_tokens` | prompt + tool-use prompt |
| Cached input (cheaper) | `cache_read_input_tokens` | `cached_tokens` | cached content |
| Cache writes | `cache_creation_input_tokens` | `cache_write_tokens` | (not charged) |
| Output, including thinking | `output_tokens` | `output_tokens` | reply + thoughts |

Dollar estimates use `src/records/pricing.ts`: standard-tier list prices for short prompts, copied from each provider's pricing page (October 5, 2026), at the price in force on the day the game started, so scheduled changes such as Gemini 3.8 Flash doubling on January 1, 2027 apply only from that day. Models not in the table are listed as "not priced" next to the cost instead of silently counting as $0, and `npm run check-models` warns when a configured model has no price.

Estimates can still differ from your bill: free tiers (Gemini's free tier costs nothing), batch or priority tiers, regional surcharges, and a refused Claude request re-run on a fallback model, which is priced as the seat's model. Games saved before cache tracking was added (October 5, 2026) have no cache counts, so all their input is billed at the full rate, and no Gemini thinking tokens.
