"""Recognize a public soundtrack locally without reading subtitles or production notes."""
import json
import os
import subprocess
import sys
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", CUDA_VISIBLE_DEVICES="")
import numpy as np
import torch
from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor

root = Path("exports/studio").resolve()
movie = Path(sys.argv[1]).resolve()
if movie.suffix != ".mp4" or movie.parent.parent != root:
    raise ValueError("Expected a studio film")
revision = "22aad52d435eb6dbaf354bdad9b0da84ce7d6156"
weights = Path.home()/".cache/huggingface/hub/models--facebook--wav2vec2-base-960h/snapshots"/revision
torch.set_num_threads(3)
processor = Wav2Vec2Processor.from_pretrained(weights, local_files_only=True)
model = Wav2Vec2ForCTC.from_pretrained(weights, local_files_only=True, use_safetensors=True).eval()
raw = subprocess.check_output([
    "node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe", "-v", "error", "-xerror",
    "-i", str(movie), "-t", "300", "-vn", "-ar", "16000", "-ac", "1", "-f", "f32le", "-"
], timeout=40)
rate = 16000
audio = np.frombuffer(raw, dtype="<f4")
words = []
with torch.inference_mode():
    for start in range(0, len(audio), 8 * rate):
        if (root/"STOP").exists():
            raise SystemExit("Cancelled")
        # A second of context on each side avoids splitting words at sheet boundaries.
        left = max(start - rate, 0)
        samples = audio[left:start + 9 * rate]
        if len(samples) < 400:
            continue
        inputs = processor(samples, sampling_rate=rate, return_tensors="pt")
        ids = model(inputs.input_values).logits.argmax(-1)[0]
        decoded = processor.decode(ids, output_word_offsets=True)
        for token in decoded.word_offsets:
            begin = left/rate + token["start_offset"] * 0.02
            end = left/rate + token["end_offset"] * 0.02
            if start/rate <= (begin+end)/2 < start/rate + 8:
                words.append([round(begin, 2), round(end, 2), token["word"]])
print(json.dumps(dict(model="facebook/wav2vec2-base-960h", revision=revision,
    settings="greedy CPU CTC at 16 kHz, 8s windows with 1s overlap context", seconds=len(audio)/rate,
    words=words, limitation="Approximate recognition. Words and times can be wrong. No listening or acting judgment.")))
