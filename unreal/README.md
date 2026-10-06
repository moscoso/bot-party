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
