"""Local, stateless multiple-choice inference. No episode metadata or answer key."""
import json
import os
import sys
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", CUDA_VISIBLE_DEVICES="")
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

torch.set_num_threads(4)
root = Path("exports/studio")
weights = root / "models/qwen"
tokenizer = AutoTokenizer.from_pretrained(weights, local_files_only=True)
model = AutoModelForCausalLM.from_pretrained(
    weights, local_files_only=True, use_safetensors=True, dtype=torch.float32
).eval()
letters = [tokenizer.encode(letter, add_special_tokens=False) for letter in "ABC"]
assert all(len(tokens) == 1 for tokens in letters)
answers = []
with torch.inference_mode():
    for prompt in json.load(sys.stdin):
        if (root / "STOP").exists():
            raise SystemExit("Cancelled")
        tokens = tokenizer.apply_chat_template(
            prompt, tokenize=True, add_generation_prompt=True, return_tensors="pt"
        )
        if tokens.shape[-1] > 1024:
            raise ValueError("Question too long")
        logits = model(tokens).logits[0, -1]
        scores = [round(float(logits[ids[0]]), 4) for ids in letters]
        answers.append({"logits": scores, "firstToken": int(logits.argmax())})
print(json.dumps(answers))
