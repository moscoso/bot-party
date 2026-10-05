# The games

## Spyfall

Everyone except one player (the spy) gets the same secret location and a role there.

**Flow**
1. A random player asks someone a question; whoever answers asks next (they can't bounce the question straight back).
2. Once everyone has answered at least once, a player may use their turn to **accuse** someone (once per game, if enabled). The accused defends, everyone else votes YES/NO at once (accuser counts YES, accused counts NO), and a majority convicts. The spy may instead **guess the location**.
3. When the rounds run out, everyone votes at once for the spy.

**Endings**
- Spy guesses the location mid-game: right → spy wins, wrong → civilians win.
- Innocent player convicted (accusation or final vote) → spy wins.
- Final vote ties → nobody is accused; the spy slips away.
- Spy caught → one last guess: right → spy still wins, wrong → civilians win.

**Settings**: question rounds (1-30), location (random or a specific one, including custom ones), AI reactions, accusations on/off.
**Balance tag**: `location`. **Highlights**: caught spy names the location, risky early guesses, spies framing innocents, spies surviving accusations.

Players: 3-8. Content: 30 built-in locations plus custom ones (Content page, or `data/content/spyfall-locations.json`).

## One Night Ultimate Werewolf

A faithful implementation of the base game by Bezier Games.

**Setup**: the deck has players + 3 cards. Each player gets one; three go face down in the center, so nobody knows which roles are in play.

**Night**: roles wake in this order, and every role in the deck is called even if its card is in the center, so the calls give nothing away:

| Role | Night action |
|---|---|
| Doppelgänger | Looks at another player's card and becomes that role and team. Seer, Robber, Troublemaker or Drunk: acts right away. Werewolf, Minion or Mason: wakes again with them. Insomniac: wakes again after the Insomniac. If the Doppelgänger card later moves, whoever holds it is the copied role. |
| Werewolves | See each other. A lone werewolf may look at one center card. |
| Minion | Sees who the werewolves are (they don't know the Minion). |
| Masons | See each other. A lone Mason learns the other Mason card is in the center. |
| Seer | Looks at one other player's card, or two center cards. |
| Robber | May swap cards with another player and look at the new card. Becomes that role and team, without acting again. |
| Troublemaker | May swap two other players' cards without looking. |
| Drunk | Must swap with a center card without looking. |
| Insomniac | Looks at their own card at the end of the night. |

Players wake according to the card they were **dealt**, even if it was taken before their turn.

**Day**: a set number of discussion rounds; each player speaks once per round and may claim any role (lying allowed). Claims are tracked and shown to everyone.

**Vote**: everyone votes at once.
- The player(s) with the most votes die, but only if someone got at least 2 votes. Ties at the top all die.
- A Hunter who dies takes their vote target down too (and a Hunter shot by a Hunter fires as well).

**Winning** is by the card in front of you at the end of the night:
- **Village**: a werewolf died; or no player is a werewolf and nobody died.
- **Werewolves + Minion**: at least one player is a werewolf and no werewolf died. The Minion wins with them even if the Minion dies. With no werewolves among the players, the Minion wins if anyone else dies.
- **Tanner**: wins only by dying. If the Tanner dies and no werewolf does, the werewolves can't win. If a werewolf dies too, the village wins as well.
- It's possible for nobody to win (no werewolves in play, but someone died).

**Decks**: *Recommended* (grows with the table: core roles, then Villager, Insomniac, Drunk, Minion, Tanner, Hunter, Masons in pairs), *Beginner* (Werewolves, Seer, Robber, Troublemaker, Villagers), *Chaos* (Doppelgänger and every base role that fits), or *Custom* (e.g. `2x werewolf, seer, robber, troublemaker, drunk, insomniac`). Custom decks must have exactly players + 3 cards, at least one Werewolf, and no more copies than the base game has.

**Settings**: deck, discussion rounds (1-6), AI reactions. Players: 3-10.
**Balance tags**: `deck`, `wolvesInPlay`. **Highlights**: Tanner wins, bluffs that worked, contested claims (two players claiming the same one-of-a-kind role), werewolves caught, Hunter revenge, players who switched sides overnight, no werewolves at the table, nobody dies.

What viewers see: all-seeing spectators see every night action and each player's current card as it changes; each seat sees only its own night info; the audience sees the night calls and the day.
