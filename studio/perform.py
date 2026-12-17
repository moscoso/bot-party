"""Local preset acting only. One seeded take per scripted line, cached by direction."""
import os
os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1")
from pathlib import Path
import json, hashlib, sys
import torch
import soundfile as sf
from faster_qwen3_tts import FasterQwen3TTS

root = Path("exports/studio")
project = sys.argv[1] if len(sys.argv) > 1 else "support"
if project not in {"support", "casebook", "coaster"}:
    raise ValueError("Unknown script")
folder = root / project
folder.mkdir(exist_ok=True)
script = json.loads(Path("studio", project+".json").read_text(encoding="utf8"))
revision = "0c0e3051f131929182e2c023b9537f8b1c68adfe"
path = Path.home()/".cache/huggingface/hub/models--Qwen--Qwen3-TTS-12Hz-1.7B-CustomVoice/snapshots"/revision
lock = root / "worker.lock"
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
            sf.write(file, waves[0], rate)
        takes.append(dict(role=role, text=text, gap=gap, instruction=prompt, voice=speaker, seed=seed,
                          file=file.name, duration=sf.info(file).duration))
        print(index,file.name,round(takes[-1]["duration"],2),flush=True)
    (folder/"takes.json").write_text(json.dumps(dict(revision=revision,takes=takes),indent=2),encoding="utf8")
finally:
    lock.unlink()
