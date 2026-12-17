"""Offline one-token decisions. The TypeScript referee supplies only legal options."""
import json
import os
import sys
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1")
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

weights = Path("exports/studio/models/qwen")
tokenizer = AutoTokenizer.from_pretrained(weights, local_files_only=True)
model = AutoModelForCausalLM.from_pretrained(
    weights, local_files_only=True, use_safetensors=True, dtype=torch.bfloat16
).cuda().eval()

with torch.inference_mode():
    for line in sys.stdin:
        request = json.loads(line)
        choices = request["choices"]
        tokens = [tokenizer.encode(str(n), add_special_tokens=False) for n in choices]
        assert all(len(item) == 1 for item in tokens)
        inputs = tokenizer.apply_chat_template(
            [{"role": "user", "content": request["prompt"]}],
            tokenize=True, add_generation_prompt=True, return_tensors="pt"
        )
        ids = inputs if torch.is_tensor(inputs) else inputs["input_ids"]
        logits = model(ids.cuda()).logits[0, -1, [item[0] for item in tokens]].float()
        probabilities = torch.softmax(logits / request["temperature"], dim=0).cpu()
        rng = torch.Generator().manual_seed(request["seed"])
        pick = torch.multinomial(probabilities, 1, generator=rng).item()
        print(json.dumps({"card": choices[pick]}), flush=True)
