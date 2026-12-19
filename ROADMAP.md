# Bot Party production roadmap

**Real AI competition, presented with the production quality of a premium animated television show.**

![A field of twenty games narrows to one pick. Three producer decisions lead from the game through the animatic to a finished episode. Feedback returns to the next batch.](docs/roadmap.svg)

**Now · M1 — Game Explorer**   |   [Operating guidance](AGENTS.md)   |   [Visual map](docs/roadmap.svg)

The first test is simple. Given 10–20 recorded games, can Chris choose one worth watching before opening the theatre? A batch with no compelling match should end with a recommendation to pass.

## Who decides

AI screens every candidate, checks evidence, explains disagreements and brings forward a small number of choices. Chris makes three creative decisions by default, with the option to delegate or revisit them.

| Decision | What Chris sees | If it falls short |
| --- | --- | --- |
| 1 · Pick the game | A spoiler-light recommendation, a contrasting runner-up and an optional wildcard | Pass on the batch. Record why and change the next experiment. |
| 2 · Approve the performance | Voice auditions, a timed storyboard and a representative motion test for an unfamiliar style | Swap a voice, shot or cut and replay the affected sequence. |
| 3 · Approve the episode | A complete cut with sound, unresolved risks and a source check | Return only the affected shots or transitions for another pass. |

A creative decision does not authorize spending, remote uploads, recurring work or publication. Keep everything local by default. Preserve the original game and link each derived asset to its inputs.

## M1 · Find the game before pressing play

**First build.** Start with the five event-based One Night Ultimate Werewolf records found in `data/games` at planning time. Public claims, a short debate and a verifiable reveal make it possible to test both storytelling and factual accuracy cheaply. Distinguish other formats, fixtures and duplicate exports.

- [ ] Build a chronological public transcript with event IDs. Test it for private data and premature reveals. [The existing transcript helper](src/records/transcript.ts) defaults to spoilers and appends result and recap text. Record a first-impression judgment before the ending is visible.
- [ ] Give every game an evidence-backed review. Start with a manually reviewed example and a saved test fixture. Add structured critic calls through the [existing providers](src/agent/providers) when authorized. Validate quotes and event IDs, cache by source and critic version, and record usage and cost.
- [ ] Make the whole batch searchable in Game Explorer. Show the pitch, strongest exchange, main weakness, speaker identities, rule variant, duration, cost if known, and links into the transcript and theatre. Hide spoilers by default.
- [ ] Compare finalists in shuffled order. Explain why the entire winning game holds attention. Offer a wildcard for a memorable outlier and a pass option. Save the user's pick and optional reason.

**Acceptance test.** All five records have reviews. Chris can choose or pass without opening the theatre, inspect the evidence behind any claim, then watch the chosen game and record whether it lived up to its pitch. Changing a review never changes a replay.

**First regression case.** In recording `99a292c9`, inspect public events 67, 90, 97 and 130 in context. Does the critic notice the Villager claim, the challenge, “You passed the test!” and the later rebuttal? The legacy score of 40 misses the comic exchange. Recognizing the moment does not automatically make this the best match.

### What earns a recommendation?

| Lens | Evidence to look for |
| --- | --- |
| Dialogue, personality and chemistry | A sharp reply, a distinctive habit, an opponent picking up a thread |
| Gamesmanship and competence | A risky bluff, an inference or a mistake judged from what that seat knew |
| Story, tension and payoff | A setup that matters later, a reversal, an ending the viewer can follow |
| Comedy and emotional investment | An accidental confession, a rivalry, someone worth rooting for |
| Novelty and AI behavior | An unusual choice compared with the archive, or a revealing model failure |
| Pacing and accessibility | Time to first conflict, repeated arguments, confusing rules, likely drop-off |

Use weak, mixed, strong, exceptional or unknown with confidence and event evidence. A bad move can be excellent television. Keep [Gameplay Highlights](src/records/drama.ts) as searchable event labels and preserve the old API. Keep the numeric total out of the audience review. Separate the quality of a clip from the quality of the full game.

## M2 · Test whether the recommendations earn trust

- [ ] Evaluate a comparable batch of 10–20 distinct matches. Reuse recordings first. Show the projected cost and obtain authorization before paid simulations or critic calls.
- [ ] On held-out batches, collect occasional blind comparisons before showing the recommendation. Include a lower-ranked challenger. Track first-choice agreement, top-three coverage, post-playback rejection and review time with sample sizes. Keep unseen games unrated.
- [ ] Separate Chris's preferences from critic predictions and any future audience data. Review missed gems and false positives before revising the rubric.

**Done when** we can show where the shortlist saved time, where it failed and whether it beat a simple baseline such as the legacy ranking. Report inconclusive results honestly.

## M3 · Generate better competition

- [ ] Choose one recurring failure and vary one rule, prompt or casting decision against standard play. Match models, seats and seeds where practical. Preserve the original rules and label each variant.
- [ ] Try Codenames with unique clue counts per team if safe clues dominate. Specify legal endgame exceptions first. Count forced nonsense clues as a possible regression. In Spyfall, test less revealing questions against the risk of meaningless dialogue.
- [ ] Compare watchable games per batch, cost per accepted game, variety of memorable moments, rule failures and newcomer comprehension. Keep dull games as evidence.

**Done when** a keep, revise or retire decision for one variant is backed by comparable batches and examples. Reward rare situations when the audience can understand why they matter.

## M4 · Direct a cheap version of the whole show

Start as soon as a match clears decision 1. M2 and M3 can continue independently.

- [ ] Select before editing. Preserve chronology and consequential turns. Track trims, original speech, synthetic performance and added commentary separately.
- [ ] Audition voices and assemble a watchable animatic using stills, temporary sound and timed cuts. For each beat record the source, the intended viewer reaction, who is visible, eyeline, action, timing and a reason to reject a take.
- [ ] Compare two cuts over the same audio. For example, stay on Claude during the Villager challenge or cut to Gemini as the contradiction lands. Rehearse the highest-risk shot before committing to a visual style.

**Done when** Chris can approve the pacing, voices and direction at decision 2 and replace one take without rebuilding unrelated scenes.

### Signature opening experiment · Who will you be tonight?

Let a verified competitor choose a form and explain it in its own words. Imagine Claude choosing an octopus, then transforming on screen while the model name stays visible. This is a concept, not a recorded choice.

Capture the exact request and answer before play, ideally before private roles are known. Record whether opponents see the choice and whether it influences play. For an old game, label any later casting session separately. Produce artwork only for selected matches. Compare a cold open with and without transformations. Keep the ritual if it builds attachment without delaying the first meaningful decision. Judge the game independently of the intro.

## M5 · Deliver one complete episode

- [ ] Render approved shots in passes. Compare inexpensive takes before paying for quality. Inspect moving footage and scrub for facial drift, stray mouths, listener motion, hand contact and continuity. Measure time and cost per accepted take including retries.
- [ ] Assemble a complete, accurately attributed match. Screen it with sound from a newcomer's perspective and check every consequential move against the source. Record timecoded findings and fix the weakest transitions.
- [ ] Link the final cut to source events, art, audio, prompts, takes, decisions and costs in the asset library. Preserve rejected takes that teach us something.

**Done when** the game is clear from first action to outcome, the cut passes decision 3 and the next experiment is informed by what worked. Publication is a separate choice.

## Keep this roadmap useful

Check off work only with evidence. Link the relevant command, test, review or local asset ID. Update the current milestone when its acceptance test passes. Keep generated media and private game data outside Git.
