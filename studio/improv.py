"""Generate bounded, offline acting takes from a local script. Keep raw output for comparison."""
import json
import os
import sys
from pathlib import Path
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

root = Path("exports/studio")
config = json.loads(Path("studio/one-star.json").read_text(encoding="utf8"))
folder = root / "ratings"
folder.mkdir(exist_ok=True)
lock = root / "worker.lock"
blind = "--blind" in sys.argv
output = folder / (("blind-" if blind else "improv-") + str(config["seed"]) + ".json")
if output.exists():
    raise SystemExit("Already generated")
with lock.open("x") as handle:
    handle.write(str(os.getpid()))
try:
    weights = root / "models/qwen"
    tokenizer = AutoTokenizer.from_pretrained(weights, local_files_only=True)
    model = AutoModelForCausalLM.from_pretrained(weights, local_files_only=True, use_safetensors=True,
        dtype=torch.bfloat16).cuda().eval()
    records = []
    for item in config["rounds"]:
        for fact in item["facts"]:
            if (root / "STOP").exists():
                raise SystemExit("Cancelled")
            seed = config["seed"] + len(records)
            torch.manual_seed(seed)
            subject = "a mystery product" if blind else "your " + item["answer"]
            prompt = ("You are " + item["role"] + " leaving a one-star review of " + subject +
                ". Write a funny complaint in first person about this detail: " + fact +
                ". Do not name the object. Just one short spoken sentence, no headings or quotes. Under fifteen words.")
            ids = tokenizer.apply_chat_template([{"role":"user","content":prompt}],add_generation_prompt=True,
                tokenize=True,return_tensors="pt")
            if not torch.is_tensor(ids):
                ids = ids["input_ids"]
            ids = ids.cuda()
            with torch.inference_mode():
                generated = model.generate(ids,attention_mask=torch.ones_like(ids),do_sample=True,
                    temperature=.8,top_p=.92,max_new_tokens=42,pad_token_id=tokenizer.eos_token_id)
            response = tokenizer.decode(generated[0,ids.shape[1]:],skip_special_tokens=True).strip()
            records.append(dict(seed=seed,prompt=prompt,answer=item["answer"],text=response,
                tokens=generated.shape[1]-ids.shape[1]))
            print(seed,ascii(response),flush=True)
    with output.open("x",encoding="utf8") as handle:
        json.dump(dict(model="Qwen2.5-1.5B-Instruct",temperature=.8,top_p=.92,records=records),handle,indent=2)
finally:
    lock.unlink()
