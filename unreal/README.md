# Bot Party Theater (Unreal)

An Unreal Engine 5.8 project that performs Bot Party replays with MetaHumans. It reads the export folders that `npm run export -- <replayId> --voice` writes (format: [docs/EVENTS.md](../docs/EVENTS.md)).

Blueprint and Python only (no C++, so no Visual Studio needed). Git holds the project file, config and Python; MetaHumans and other assets stay on your machine.

| Path | What |
|---|---|
| `BotPartyTheater/BotPartyTheater.uproject` | Open this (double-click) |
| `BotPartyTheater/Content/Python/botparty/` | Scripts that run inside Unreal |
| `tools/ue.py` | Runs Python inside the open editor from a terminal |

## Running Python in the open editor

Turn on remote execution once: **Edit > Project Settings > Plugins > Python > Enable Remote Execution**. It only listens on this machine. Then, using the Python that ships with Unreal:

```bash
PY="C:/Program Files/Epic Games/UE_5.8/Engine/Binaries/ThirdParty/Python3/Win64/python.exe"
"$PY" unreal/tools/ue.py "print(unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world().get_name())"
"$PY" unreal/tools/ue.py --file unreal/BotPartyTheater/Content/Python/botparty/probe.py
```

## Headless (no editor window)

```bash
"C:/Program Files/Epic Games/UE_5.8/Engine/Binaries/Win64/UnrealEditor-Cmd.exe" unreal/BotPartyTheater/BotPartyTheater.uproject -run=pythonscript -script="unreal/BotPartyTheater/Content/Python/botparty/probe.py" -unattended -nosplash
```

`botparty/probe.py` turns one voiced line from the newest export into MetaHuman face animation (audio-driven solve with the line's mood) and writes `Saved/BotParty/probe.json`.

## The Theater level

`botparty/build_theater.py` builds `/Game/BotParty/Maps/Theater` (the startup map): a round table, one MetaHuman reused for every seat for now (`--metahuman /Game/MetaHumans/<Name>/BP_<Name>`, `--seats N`), a key light and a wide camera. Re-running it replaces what it built, so the level itself isn't in git; the script is.

```bash
"$PY" unreal/tools/ue.py --file unreal/BotPartyTheater/Content/Python/botparty/build_theater.py -- --seats 4
```

Assembled MetaHuman blueprints face their actor's +Y axis, not +X; the script accounts for that.

## Performing a replay

`botparty/perform_replay.py` turns an export into a video, in three phases (or `--phase all`):

| Phase | What it does |
|---|---|
| `prepare` | Imports every voiced line; for player lines, solves the face from the audio in the line's mood and exports a face animation (cached, so re-runs are quick) |
| `stage` | Rebuilds the Theater with one seat per player, adds a close-up camera per seat, and builds a Level Sequence: each line's audio, the speaker's face animation, and a cut to the speaker (narrator lines play over the wide shot). Leaves it open in Sequencer, ready to play |
| `render` | Renders the sequence to `Saved/MovieRenders/<game>_<id>.mp4` with sound (1280x720) |

```bash
"$PY" unreal/tools/ue.py --file unreal/BotPartyTheater/Content/Python/botparty/perform_replay.py -- --phase all --export exports/<game>-<id>
```

`--fresh` deletes the replay's imported audio and face solves first. Known limits for now: one MetaHuman plays every seat, bodies hold the A-pose, and heads don't move (the face is driven directly, so head motion would pull the neck out of the collar).
