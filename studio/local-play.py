"""Stateless inference for studio self-play. No downloads or external endpoints."""
import json
import os
import sys
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1")
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

root = Path("exports/studio")
model_path = root / "models/qwen"
tokenizer = AutoTokenizer.from_pretrained(model_path, local_files_only=True)
model = AutoModelForCausalLM.from_pretrained(
    model_path, local_files_only=True, use_safetensors=True, dtype=torch.bfloat16
).eval().cuda()
for line in sys.stdin:
    if (root / "STOP").exists():
        break
    request = json.loads(line)
    torch.manual_seed(request["seed"])
    with torch.inference_mode():
        tokens = tokenizer.apply_chat_template(
            [{"role": "user", "content": request["prompt"]}],
            tokenize=True, add_generation_prompt=True, return_tensors="pt"
        ).cuda()
        assert tokens.shape[-1] <= 1024
        # Only continuations that spell a legal guess are available to the guesser.
        choices = [tokenizer.encode(word, add_special_tokens=False) + [tokenizer.eos_token_id]
                   for word in request.get("options", [])]

        def allowed(batch, sequence):
            prefix = sequence[tokens.shape[-1]:].tolist()
            return sorted({word[len(prefix)] for word in choices if word[:len(prefix)] == prefix})

        result = model.generate(tokens, attention_mask=torch.ones_like(tokens),
                                prefix_allowed_tokens_fn=allowed if choices else None,
                                do_sample=True, temperature=0.7, top_p=0.9,
                                max_new_tokens=18, pad_token_id=tokenizer.eos_token_id)
        output = result[0, tokens.shape[-1]:]
        print(json.dumps({"answer": tokenizer.decode(output, skip_special_tokens=True),
                          "tokens": result.shape[-1]}), flush=True)
