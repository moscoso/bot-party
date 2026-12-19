"""Local preset acting only. One seeded take per scripted line, cached by direction."""
import os
os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1")
from pathlib import Path
import json, hashlib, sys, re
import torch
import soundfile as sf
from faster_qwen3_tts import FasterQwen3TTS

root = Path("exports/studio")
project = sys.argv[1] if len(sys.argv) > 1 else "support"
series = re.fullmatch(r"series-[1-9][0-9]{0,2}", project)
midway = re.fullmatch(r"midway-[0-9]+", project)
retake = re.fullmatch(r"retake-[0-9a-f]{16}", project)
automatic = series or midway or retake or project in {"beach", "beach-pickups"} or re.fullmatch(r"(?:dissent|echo|parallel)-[0-9a-f]{8}", project)
if not automatic and project not in {"race-host", "stage-floor", "same-math-recast", "same-math", "high-five", "two-seats", "chefs", "first-target", "swap-ballot", "swap-cards", "divide", "homework", "blind-retake", "blind-swap", "parallel-host", "support", "casebook", "coaster", "ratings", "match", "orbit", "theatre", "five", "campaign", "office", "toys", "second", "reckoning", "verdict", "showdown", "discard", "alibi", "bluff", "outfit", "outfit-radio", "receipts", "duet", "pressure", "seer", "parallels"}:
    raise ValueError("Unknown script")
folder = root / project
if series:
    folder = root / "five" / project
elif project.startswith("dissent-"):
    folder = root / "dissent" / project
folder.mkdir(exist_ok=True, parents=True)
script_path = folder / "script.json" if automatic or project in {"ratings", "campaign", "office", "second", "parallels"} else Path("studio", project+".json")
if project == "outfit-radio":
    script_path = Path("studio/outfit.json")
script = json.loads(script_path.read_text(encoding="utf8"))
if project == "outfit-radio":
    script.update(script["radio"])
revision = "0c0e3051f131929182e2c023b9537f8b1c68adfe"
path = Path.home()/".cache/huggingface/hub/models--Qwen--Qwen3-TTS-12Hz-1.7B-CustomVoice/snapshots"/revision
lock = root / "worker.lock"
worker_owned = automatic or (project in {"stage-floor", "same-math-recast", "same-math", "office", "toys", "second", "reckoning", "verdict", "bluff", "receipts", "seer", "parallels"} and os.environ.get("BOT_PARTY_WORKER_PID"))
if worker_owned:
    # Windows venv launches an intermediate process, so the immediate parent is not Node.
    if lock.read_text().strip() != os.environ.get("BOT_PARTY_WORKER_PID"):
        raise RuntimeError("Voice generation requires a worker-owned lease")
else:
    with lock.open("x") as handle:
        handle.write(str(os.getpid()))
try:
    model = FasterQwen3TTS.from_pretrained(str(path), device="cuda", dtype=torch.bfloat16)
    model.generate_custom_voice(text="Ready.", speaker="ryan", language="English", max_new_tokens=40)
    takes = []
    for index, line in enumerate(script["lines"]):
        role, text, gap, direction = line[:4]
        if (root/"STOP").exists():
            raise SystemExit("Cancelled")
        speaker, profile = script["voices"][role]
        seed = script["seed"] + index
        prompt = profile + " " + direction
        key = hashlib.sha256(json.dumps([text,speaker,prompt,seed,revision]).encode()).hexdigest()[:16]
        file = folder / (key+".wav")
        if not file.exists():
            torch.manual_seed(seed)
            waves, rate = model.generate_custom_voice(text=text, speaker=speaker, language="English",
                instruct=prompt, max_new_tokens=55+9*len(text.split()))
            temporary = file.with_suffix(".part.wav")
            sf.write(temporary, waves[0], rate)
            temporary.replace(file)
        takes.append(dict(role=role, text=text, gap=gap, instruction=prompt, voice=speaker, seed=seed,
                          file=file.name, duration=sf.info(file).duration))
        print(index,file.name,round(takes[-1]["duration"],2),flush=True)
    manifest = folder/"takes.tmp"
    manifest.write_text(json.dumps(dict(revision=revision, provider="qwen",
        model="Qwen3-TTS-12Hz-1.7B-CustomVoice", script=script_path.as_posix(),
        producer="studio/perform.py", takes=takes),indent=2),encoding="utf8")
    manifest.replace(folder/"takes.json")
finally:
    if not worker_owned:
        lock.unlink()
