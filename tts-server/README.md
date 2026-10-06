# Local voice server (Qwen3-TTS)

Bot Party's free voices: [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) running on your own NVIDIA GPU, behind a small HTTP server on `127.0.0.1`. Bot Party's server calls it (browsers never do), caches every clip on disk, and plays it in the game view, so a line voiced once replays instantly.

- **9 built-in voices** that act out each line's tone ("Speak angrily, sharp and intense.").
- **Your own voices**: design one from a description, or clone a short recording. Do this on Bot Party's Content page.
- **Word timings** for lip sync and subtitles: the finished audio is aligned to the text with wav2vec2.
- **Speed**: about 2.8x faster than real time on an RTX 4070, thanks to [faster-qwen3-tts](https://github.com/andimarafioti/faster-qwen3-tts) (CUDA graphs).

## Requirements

- An NVIDIA GPU with CUDA, Windows or Linux. Built-in voices need about 6 GB of free GPU memory; custom voices too, about 11 GB. With less, the server unloads one model to load the other, which takes about 6 seconds each time it switches.
- [uv](https://docs.astral.sh/uv/getting-started/installation/), which installs Python and the packages.
- About 18 GB of disk: 4.8 GB of packages in `tts-server/.venv` and 13 GB of models in the Hugging Face cache (`~/.cache/huggingface/hub`).

## Setup and use

```bash
npm run tts:setup
```

This installs Python 3.12 into `tts-server/.python` (not on PATH, not in the registry) and the packages into `tts-server/.venv`, then downloads the models. Add `-- --core` to skip the two models only custom voices need (saves 9 GB).

```bash
npm run tts
```

This starts the server; loading the models takes 20-45 seconds, and until then lines aren't voiced. Qwen3-TTS is Bot Party's default voice provider. You can also pick it explicitly on the Play screen (under Players) or next to 🔊 while watching; then turn voices on with 🔊. Only one copy runs per port: a second `npm run tts` exits and says the port is taken.

| Model | Size | Used for |
|---|---|---|
| `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice` | 4.5 GB | The built-in voices, with direction |
| `facebook/wav2vec2-base-960h` (weights only) | 0.4 GB | Word timings |
| `Qwen/Qwen3-TTS-12Hz-1.7B-Base` | 4.5 GB | Speaking in custom voices |
| `Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign` | 4.5 GB | Designing voices from a description |

Override them with `QWEN_TTS_CUSTOM_MODEL`, `QWEN_TTS_ALIGN_MODEL`, `QWEN_TTS_CLONE_MODEL` and `QWEN_TTS_DESIGN_MODEL` (see `models.py`). The 0.6B CustomVoice model ignores direction, so tones would be lost.

## Voices

| id | Voice | Native language |
|---|---|---|
| `serena` | Warm, gentle young woman | Chinese |
| `aiden` | Sunny American man, clear midrange | English |
| `vivian` | Bright, slightly edgy young woman | Chinese |
| `uncle_fu` | Seasoned man, low and mellow | Chinese |
| `sohee` | Warm woman, rich emotion | Korean |
| `dylan` | Youthful Beijing man, clear and natural | Chinese |
| `ono_anna` | Playful woman, light and nimble | Japanese |
| `eric` | Lively Chengdu man, husky and bright | Chinese |
| `ryan` | Dynamic man with a strong rhythmic drive (the narrator) | English |

All of them speak English. Only Ryan and Aiden are native speakers; the others have an accent. Seats get them in this order, alternating like the ElevenLabs voices. Change the order with `QWEN_TTS_VOICES` and the narrator with `QWEN_TTS_NARRATOR`, or pick a voice per seat on the Play screen.

**Custom voices** are a reference clip and its transcript, saved in `data/content/voices/` (git ignores it, because a recording can be a real person's voice). Designed voices keep the audition clip you liked. Cloned voices keep your recording: 5-15 seconds of clear speech from one speaker, and the transcript gives the best likeness. **Only clone your own voice or someone who agreed to it.**

## How lines are performed

Each line's tone becomes a plain-English direction (`TONE_DIRECTION` in `src/voice/qwen.ts`), and the narrator has its own. The direction is part of each clip's cache key, so changing it re-voices lines the next time they play. Built-in voices follow direction well. For custom voices it's experimental upstream: it often works, but less reliably.

## API

| Method | Path | |
|---|---|---|
| GET | `/health` | `{ ok, status, error, device, models, presets, voices }` |
| POST | `/speak` | `{ text, voice, instruct? }` → `{ audio (base64 MP3), durationMs, words: [{ text, startMs, endMs }] }` |
| POST | `/design` | `{ description, text? }` → `{ draft, audio, durationMs, text }` |
| POST | `/voices` | `{ id, name, draft }` or `{ id, name, audio (base64), transcript? }` |
| DELETE | `/voices/<id>` | |

The server listens on `127.0.0.1` only. `npm run tts` uses the port from `QWEN_TTS_URL` (default 8765).

## Troubleshooting

- **"The local voice server isn't running"**: start it with `npm run tts` and leave that terminal open.
- **"The GPU is out of memory"**: close other GPU-heavy apps (Unreal, games), or stick to built-in voices.
- **The first line is slow**: each model takes a few seconds to load the first time it's needed, and each later line takes roughly a third of its length.

## Removing it

Delete `tts-server/.venv` and `tts-server/.python`, then the `models--Qwen--Qwen3-TTS-*` and `models--facebook--wav2vec2-base-960h` folders in `~/.cache/huggingface/hub`.

## Licenses

Qwen3-TTS (code and weights) and wav2vec2-base-960h are Apache 2.0; faster-qwen3-tts is MIT; lameenc (MP3 encoding) wraps LAME (LGPL).
