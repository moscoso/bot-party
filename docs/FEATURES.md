# Features

## Seating a table

Each seat is an AI (Claude, GPT or Gemini) or a human.

- **Mode** (AI): *stateless* resends the conversation every turn; *stateful* keeps it on the provider's side (OpenAI Conversations API, Gemini Interactions API). Claude is always stateless.
- **Model** (AI, via the API or CLI): override the provider default per seat, e.g. one GPT seat on `gpt-6.1-sol` and another on `gpt-6-luna`.
- **Personality** (AI): changes how a player talks, probes, answers, suspects and decides. It's added to the system prompt in every game.
- **Name**: optional; defaults to the provider name (`Claude`, `GPT-1`, `GPT-2`...) or `Human`.

### Personalities

| ID | Name | Plays like |
|---|---|---|
| `neutral` | Balanced | Standard play |
| `aggressive` | Aggressive | Direct, confrontational, first to accuse |
| `quiet` | Quiet Observer | Says little, watches a lot |
| `paranoid` | Paranoid | Suspects everyone, over-explains |
| `comedic` | Class Clown | Jokes, puns, dramatic decisions |
| `analytical` | Detective | Evidence and contradictions |
| `social` | Social Butterfly | Warm, trusting, slow to accuse |

Create your own on the **Content** page (saved to `data/content/personalities.json`). A personality is five short trait lines: style, questioning, answering, suspicion, decisions.

### Presets

- **Game presets** set rules, e.g. ONUW *First game* (beginner deck, 2 rounds) or Spyfall *Quick round*.
- **Table presets** seat players: *Model showdown* (one seat per provider, no personalities), *Chaos table*, *Detective duel*, *Full house* (8 players, every personality). Seats marked "any" rotate through the providers you have keys for.

### Reactions

AI players who aren't involved can react out loud to what was just said: an emoji plus a gut reaction of a few words ("oh, come ON"), or nothing if it doesn't move them. At most two react to any line, and whoever the line names gets first say. Frequency: always, frequent (75%), sometimes (50%), rare (25%), never. Reactions make games livelier and cost more. Each reactor's private read goes into their plan, never into the public reaction.

## Watching

- **Visual board**: a ring of players; speech in the middle of the table, with the speaker highlighted; the phase, round and game status above; announcements for votes and results; a night-time glow in ONUW.
- **Stage** (2D): code-drawn characters behind a desk perform the game: lip sync from the voice's word timings (or an estimate when voices are off), a facial expression for every tone, players turning to whoever is speaking, reaction bubbles, eyes shut at night (except whoever is acting), a spotlight on the speaker, and subtitles that light up word by word. Each provider, personality and seat gets its own look; `#/faces` shows every character in every tone.
- **3D** (experimental): TalkingHead avatars (three.js) in a shallow arc perform the game the same way: lip sync from the same word timings, a mood per tone with occasional gestures (a shrug, pointing), listeners making eye contact with the speaker, voters pointing, sleep at night, thumbs-up for the winners. TalkingHead and four sample avatars (about 33 MB, free for non-commercial use) load from a CDN the first time you open the view.
- **Log**: grouped by phase, with an inspector for every AI prompt and reply (time, tokens, retries) and each AI's system prompt. It holds the whole game as soon as a replay opens (in a live game, everything so far). Lines playback hasn't reached yet are dimmed, the current line is marked and followed (scroll away to read freely, scroll back to follow again), and ▶ on any line or phase plays the game from there.
- **Viewer**: *All-seeing* shows every secret and each AI's thoughts. *Audience* shows public events only and lets you pick a suspect, who is checked at the reveal. *A seat* shows exactly what that player knows.
- **Thoughts** (all-seeing only): every AI reply starts with a short private plan, written in the player's own voice before the line it says ("I'll claim Troublemaker with a swap that breaks nothing…"), so thoughts cost no extra AI calls. Just before a player acts, their thought plays out: a cloud by their seat, an italic 💭 caption, and on the stages a look into the middle distance (2D) or at the audience (3D) with their lips still, since nobody at the table hears it. With voices on, Qwen3-TTS says it quietly to themselves; ElevenLabs doesn't voice thoughts, which would add as many lines again to the bill. Pick how many play next to the viewer:
  - **💭 Thoughts before moves** (default): the thought behind each player's own line, vote and night action, except routine ones (Secret Hitler's vote every round).
  - **💭 Every thought**: also those, and what listeners think when they react or stay quiet.
  - **💭 Thoughts off**.
  
  Every thought is listed beside the board and in the log either way.
- **Playback**: pause, 0.5x-3x, *Catch up* to jump to the latest event. Thoughts make a game longer to watch, up to about 10 seconds each.
- **Jump anywhere**: the timeline under the controls has a tick for every phase. Drag it, click a tick, or pick a phase from *Jump to…*. It goes backwards too (the table is rebuilt instantly up to that point), works in live games, and while paused shows the new spot and waits there. A highlight's *Jump here* plays from that moment.
- **Audio details** (🎛️, next to the volume): a card for the line playing now: who's speaking, the voice and model, the tone, the player's delivery note, the exact direction the voice model got, and the clip's length, word count and whether it came from the cache, with links to the audio and its word timings, and ▶ *Again*. The last 8 lines stay listed: click one to look at it again, or to see why it wasn't voiced.
- **Tones and delivery**: AI players pick the emotion each line is delivered with (MetaHuman's mood list: confident, playful, anger, fear...), which the speaker's avatar shows. They also write a short actor's note ("mock outrage", "slow and deadly calm") that Qwen3-TTS voices act out and the board shows next to the speaker.
- **Voices** (🔇/🔊): **off by default** and remembered. Each player keeps one voice for the whole game, and a narrator calls the big moments. Pick who voices the lines on the Play screen before the game starts (under Players), or next to 🔊 while watching. It's one setting, and nothing is billed unless you pick ElevenLabs:
  - **🖥️ Qwen3-TTS (local)**: free, on your own NVIDIA GPU (`npm run tts:setup` once, then `npm run tts`; see [tts-server/README.md](../tts-server/README.md)). Every line is performed in its tone (angry, scared, playful...), about 2.8x faster than real time on an RTX 4070. Nine built-in voices plus your own (see Content).
  - **☁️ ElevenLabs**: no GPU needed; new lines use credits (`ELEVENLABS_API_KEY`; the default voices work on the free plan).
  
  Only the lines you actually play get voiced: the one about to play first, then a few ahead, so playback doesn't stall. In a replay, **⬇ Preload voices** (next to the timeline) voices every line now instead: exactly what playback will play, thoughts included, from wherever playback is to the end and then the rest. A progress bar shows how many are ready and roughly how long is left, and green runs under the timeline show which parts are ready (lines voiced before count too). It works a couple of lines at a time, so the line about to play never waits behind it; jumping makes it voice from the new spot first. With ElevenLabs it says how many characters it would bill before starting. Clips are cached on disk, so replays you've already heard replay instantly and free. On the Stage and 3D views, the captions follow the voice word by word, including reactions; the narrator's lines show in the banner.
- **Seat voices**: on the Play screen each seat can have a voice (or *Auto*: the next unused one).
- **Cost meter**: live tokens and estimated cost at list prices, with prompt-cache discounts and thinking tokens counted for every provider. Models without a known price are shown as "not priced". Set a token budget under *Advanced* to stop a game that runs long.

## Playing yourself

Seat a **Human** and choose *Watch as: My seat*. When it's your turn, a form appears: buttons for choices, text boxes for what you say. You only see your seat's information. Several humans can join the same game from different browser tabs; each opens the game (it's listed under "Running now") and switches the viewer to their own seat.

In the terminal: `npm run play -- --game spyfall --players human,anthropic,openai`.

## Demo mode

`npm run demo` starts the app with fake AI players that give random but valid answers, so you can try every screen without API keys or cost.

## Content

### Spyfall locations

30 built-in locations, plus your own:
- Add one on the Content page (name plus roles, at least 3, ideally 7).
- **Draft with AI**: give a theme ("medieval fantasy") and a count; review the drafts and save the ones you like.
- Import or export JSON: `[{ "location": "Moon Base", "roles": ["Astronaut", "Engineer", "Botanist"] }]`.

Custom locations are saved to `data/content/spyfall-locations.json`, appear in the location picker, can be dealt at random, and are listed in every AI's "possible locations".

### Voices (Qwen3-TTS)

The Content page lists every voice with a ▶ sample, and makes new ones:
- **Design a voice**: describe it ("a gravelly old sea captain with a booming laugh"), listen, and keep the one you like. Every try is a new voice.
- **Clone a recording**: 5-15 seconds of one person speaking, plus what they say for the best likeness. Only clone your own voice or someone who agreed to it.

Custom voices are saved to `data/content/voices/` (not committed to git) and show up in each seat's voice picker. They follow tones too, though less reliably than the built-in voices.

## Videos and 3D renderers

Every replay can be exported for an external renderer: `npm run export -- <replayId> --voice [--provider qwen]` writes `replay.json` (events, seats with voices, spoken lines with tones and clip IDs, the tone-to-MetaHuman-mood table) and the audio clips with word timings. The replay page also has a **Voice track** panel that voices the whole game with your chosen provider, showing first how many characters ElevenLabs would bill (Qwen3-TTS is free). See [EVENTS.md](EVENTS.md).

## Token use

Stateless AIs resend their history every turn, so long games grow quadratically in input tokens. Fewer reactions, fewer rounds, stateful mode where supported, or a cheaper model per seat all help. Prompt caching takes most of the sting out: Claude seats cache their system prompt and history, so each turn pays 5% of the input price (on Opus 5.5) for everything it already sent, and OpenAI and Gemini apply similar discounts automatically. Claude's thinking depth is set with `ANTHROPIC_EFFORT` (default `medium` on Opus 5.5; `low` is cheaper). The cost estimate uses the price table in `src/records/pricing.ts` (see [ANALYTICS.md](ANALYTICS.md#cost)); models not listed there show tokens only.
