"""Transcribe encoded sound without the original script, then assess word recovery."""
import os
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1")
from pathlib import Path
import json, sys, subprocess, re, difflib
import numpy as np
import torch
from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor

root=Path("exports/studio")
folder=root/sys.argv[1]
snapshot="22aad52d435eb6dbaf354bdad9b0da84ce7d6156"
path=Path.home()/".cache/huggingface/hub/models--facebook--wav2vec2-base-960h/snapshots"/snapshot
processor=Wav2Vec2Processor.from_pretrained(path,local_files_only=True)
model=Wav2Vec2ForCTC.from_pretrained(path,local_files_only=True,use_safetensors=True).eval().cuda()
def words(s):
    s=s.lower().replace("gpt-1","g p t one").replace("gpt-2","g p t two")
    return re.findall("[a-z]+",s.replace("’","").replace("'",""))
@torch.inference_mode()
def hear(file):
    data=subprocess.check_output(["node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe","-loglevel","error","-i",str(file),"-vn","-ar","16000","-ac","1","-f","f32le","-"],timeout=35)
    samples=np.frombuffer(data,dtype="<f4")
    x=processor(samples,sampling_rate=16000,return_tensors="pt").input_values.cuda()
    ids=model(x).logits.argmax(-1)[0].cpu()
    return processor.decode(ids,output_word_offsets=True)
rows=[]
for file in sorted(folder.glob("*-pair.mp4")):
    if (root/"STOP").exists(): raise SystemExit("Cancelled")
    out=hear(file)
    seq=int(file.name.split("-")[0])
    utterance=next(x for x in json.loads((folder/"audience.json").read_text(encoding="utf8"))["raw"] if x["seq"]==seq)
    target=words(utterance["text"].split(': "',1)[-1])
    decoded=words(out.text)
    match=difflib.SequenceMatcher(None,target,decoded,autojunk=False)
    rows.append(dict(file=file.name,event=seq,recognized=out.text,tokenSimilarity=round(match.ratio(),3),
                     differences=[dict(expected=target[i:j],heard=decoded[k:l],seconds=round(out.word_offsets[min(k,len(out.word_offsets)-1)]["start_offset"]*.02,2) if out.word_offsets else None)
                                  for op,i,j,k,l in match.get_opcodes() if op!="equal"]))
assert rows
report=dict(critic="speech-recovery-v1",model="facebook/wav2vec2-base-960h",snapshot=snapshot,
            settings="greedy CTC, 16 kHz mono, CUDA",input="one decoded audio stream per comparison",
            limitation="Recognizer errors and name spelling affect similarity. Review mismatches by ear before changing audio.",rows=rows)
(folder/"listening.json").write_text(json.dumps(report,indent=2),encoding="utf8")
print([(r["event"],r["tokenSimilarity"]) for r in rows])
