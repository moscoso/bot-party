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

Token usage comes from each provider's API response. Dollar estimates use `src/records/pricing.ts` (list prices as of October 2026); models not in the table show tokens only.
