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

## Codenames

Two teams race to find their agents among 25 words.

**Teams**: 4-10 players in two teams of at least 2, so the smallest game is 2v2. Each team has one **spymaster**, who sees the secret key, and **operatives**, who don't. By default seats alternate: seats 1, 3, 5... are Red and 2, 4, 6... are Blue, and seats 1 and 2 are the spymasters. You can also have teams and spymasters picked at random.

**The key**: 9 words for the team that goes first, 8 for the other team, 7 innocent bystanders, 1 assassin.

**A turn**
1. The spymaster gives a **clue**: one word and a number (how many words it connects; 0 or "unlimited" means no limit). The clue can't be a word still visible on the board, a form of one (CATS for CAT), or a compound built from one (HORSESHOE for HORSE). An illegal clue is rejected with the reason, and the AI gets one retry.
2. The operatives guess, up to number + 1 times, and must make at least one guess. With two or more operatives, each suggests a word out loud in turn (they hear each other, and so does the other team). The most suggested word is played, and the turn's lead operative breaks ties. The lead rotates each turn.
3. A word of your color lets you keep going. A bystander or the other team's word ends the turn (an opponent's word counts for them). The assassin ends the game.

**Winning**: reveal all of your words first, even if the other team reveals your last one for you. Revealing the assassin loses immediately.

**Who sees what**: the key goes only to the two spymasters (and all-seeing spectators), both in their prompts and as colored edges on the board. Spymasters never react to guesses, so they can't leak it. Spectators also see which words each spymaster meant with each clue. At the end, the whole key is revealed to everyone.

**Settings**: teams (alternate or random), words (Bot Party's own list of 439 words, or your own list of 25+), AI reactions (operatives only).
**Balance tags**: `firstTeam` (does going first with 9 words win more often?), `words`. **Highlights**: assassin hits, big connections (3+ words from one clue), photo finishes, comebacks from 3+ behind, handing the other team the win.

## Secret Hitler

Liberals against a hidden cabal of Fascists and their leader, Hitler. Based on [Secret Hitler](https://www.secrethitler.com/) by Goat, Wolf & Cabbage, released under CC BY-NC-SA 4.0. Bot Party follows the official rules; the prompts are its own words.

**Teams**: 5-10 players.

| Players | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|
| Liberals | 3 | 4 | 4 | 5 | 5 | 6 |
| Fascists + Hitler | 1 + 1 | 1 + 1 | 2 + 1 | 2 + 1 | 3 + 1 | 3 + 1 |

The Fascists know each other and who Hitler is. With 5-6 players Hitler knows the Fascist too; at bigger tables Hitler doesn't know who the Fascists are.

**A round**
1. **Nomination**: the Presidential candidate (clockwise from a random seat) nominates a Chancellor and says why. The last elected President and Chancellor can't be nominated; with 5 or fewer players alive, only the last Chancellor.
2. **Election**: everyone alive votes Ja! or Nein at once, with an optional short reason. More Ja! than Nein elects the government; a tie fails. A failed election moves the election tracker; at 3 the top policy is enacted automatically (no power), the tracker resets and term limits are forgotten.
3. **Legislative session**: the President draws 3 policies from a deck of 6 Liberal and 11 Fascist, discards 1 and passes 2; the Chancellor enacts 1. Nobody talks during the session. Then the President claims what they drew and passed (written like `FFL→FL`), the Chancellor claims what they got, and the table can react. Either can lie, and when the two stories don't match the game points it out. When fewer than 3 policies are left, the discards are shuffled back in.
4. **Presidential power**, on some Fascist policies:

| Players | 1st | 2nd | 3rd | 4th | 5th |
|---|---|---|---|---|---|
| 5-6 | - | - | Policy Peek | Execution | Execution |
| 7-8 | - | Investigate Loyalty | Special Election | Execution | Execution |
| 9-10 | Investigate Loyalty | Investigate Loyalty | Special Election | Execution | Execution |

- **Investigate Loyalty**: the President secretly sees a player's party (Hitler shows as Fascist), then tells the table what they saw, or doesn't. Nobody is investigated twice.
- **Special Election**: the President picks the next Presidential candidate; afterwards the order carries on from the President's left.
- **Policy Peek**: the President secretly sees the top 3 policies, and may say something about them.
- **Execution**: the President kills a player, who is out of the game. If it was Hitler, the Liberals win; otherwise the table only learns they weren't Hitler.

After 3 Fascist policies, every elected Chancellor who isn't Hitler is confirmed as not Hitler. After 5, the Chancellor may propose a veto; if the President agrees, both policies are discarded and the election tracker moves.

**Winning**
- **Liberals**: 5 Liberal policies, or execute Hitler.
- **Fascists**: 6 Fascist policies, or Hitler elected Chancellor once 3 Fascist policies are down.

**Who sees what**: each seat sees only its own role, the Fascists' night reveal (if it has one), and what it drew, was handed, peeked at or investigated. All-seeing viewers also see every role under the seats and what really happened in each session. Every prompt carries the public record of every round (governments, votes, policies, claims, powers), so the AIs can check stories against each other.

**Settings**: AI reactions. **Presets**: Small table (5), Classic (7), Lively (7 with more reactions). A 5-player game with Claude and GPT seats took about 4 minutes and $0.80 in testing.
**Balance tag**: `players`. **Highlights**: Hitler elected Chancellor, Hitler executed, photo finishes (the losers one policy away), stories that don't match (and who lied), lies about the cards, lies about an investigation, friendly fire (executing a teammate), vetoes, chaos.
