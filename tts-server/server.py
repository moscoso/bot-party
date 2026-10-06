"""
Bot Party's local voice server: Qwen3-TTS on your GPU behind a small JSON API on 127.0.0.1.

    GET    /health         readiness, the preset speakers and your custom voices
    POST   /speak          {"text", "voice", "instruct"?} -> {"audio" (base64 MP3), "durationMs", "words"}
    POST   /design         {"description", "text"?} -> {"draft", "audio", "durationMs", "text"}: a voice to audition
    POST   /voices         {"id", "name", "draft"} keeps a designed voice;
                           {"id", "name", "audio" (base64 WAV/FLAC/OGG/MP3), "transcript"?} clones a recording
    DELETE /voices/<id>

Start it with `npm run tts` (see README.md). Bot Party's server talks to it; browsers never do.
"""

import argparse
import base64
import collections
import gc
import io
import json
import re
import socket
import sys
import threading
import time
import traceback
import types
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np

# qwen-tts imports SoX's Python wrapper for its older 25 Hz tokenizer, which the 12 Hz models don't use.
# A stand-in stops it from looking for the SoX program and printing warnings at startup.
sys.modules.setdefault("sox", types.ModuleType("sox"))

import lameenc  # noqa: E402
import librosa  # noqa: E402
import soundfile as sf  # noqa: E402
import torch  # noqa: E402

from models import MODELS  # noqa: E402

LANGUAGE = "english"

# The CustomVoice model's speakers (Qwen recommends each one's native language for the best quality)
PRESETS = {
    "vivian": ("Vivian", "female", "Bright, slightly edgy young woman (native Chinese)"),
    "serena": ("Serena", "female", "Warm, gentle young woman (native Chinese)"),
    "uncle_fu": ("Uncle Fu", "male", "Seasoned man, low and mellow (native Chinese)"),
    "dylan": ("Dylan", "male", "Youthful Beijing man, clear and natural (native Chinese)"),
    "eric": ("Eric", "male", "Lively Chengdu man, husky and bright (native Chinese)"),
    "ryan": ("Ryan", "male", "Dynamic man with a strong rhythmic drive (native English)"),
    "aiden": ("Aiden", "male", "Sunny American man, clear midrange (native English)"),
    "ono_anna": ("Ono Anna", "female", "Playful Japanese woman, light and nimble (native Japanese)"),
    "sohee": ("Sohee", "female", "Warm Korean woman, rich emotion (native Korean)"),
}

# What a designed voice says while you audition it; it becomes the voice's reference clip
DESIGN_SAMPLE = ("Well, well, well. Somebody at this table is lying to us, and I intend to find out who. "
                 "Don't look at me like that. I've been honest all night.")

VOICE_ID = re.compile(r"^[a-z][a-z0-9_]{1,31}$")
MAX_BODY = 30 * 1024 * 1024
MAX_REFERENCE_SECONDS = 30


class HttpError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


class TurnLock:
    """A lock that waiting requests get in the order they arrived (threading.Lock picks any waiter), so lines
    are made in the order Bot Party asks for them: the one about to play first, then the ones after it"""

    def __init__(self):
        self._guard = threading.Lock()
        self._waiting = collections.deque()
        self._busy = False

    def __enter__(self):
        with self._guard:
            if not self._busy:
                self._busy = True
                return self
            turn = threading.Event()
            self._waiting.append(turn)
        turn.wait()
        return self

    def __exit__(self, *exc):
        with self._guard:
            if self._waiting:
                self._waiting.popleft().set()
            else:
                self._busy = False


def log(message: str) -> None:
    print(f"[tts {time.strftime('%H:%M:%S')}] {message}", flush=True)


# ---------------------------------------------------------------------------------------------- audio helpers

def level(wav: np.ndarray) -> np.ndarray:
    """Even out loudness between voices: about -20 dBFS RMS, peaks below -1 dBFS"""
    wav = np.asarray(wav, dtype=np.float32)
    rms = float(np.sqrt(np.mean(wav ** 2))) if wav.size else 0.0
    peak = float(np.max(np.abs(wav))) if wav.size else 0.0
    if rms < 1e-5 or peak < 1e-5:
        return wav
    return wav * min(0.1 / rms, 0.89 / peak)


def mp3(wav: np.ndarray, sr: int) -> bytes:
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(96)
    encoder.set_in_sample_rate(sr)
    encoder.set_channels(1)
    encoder.set_quality(2)
    pcm = (np.clip(wav, -1.0, 1.0) * 32767).astype(np.int16).tobytes()
    return bytes(encoder.encode(pcm) + encoder.flush())


def decode_audio(data: bytes) -> tuple:
    try:
        wav, sr = sf.read(io.BytesIO(data), dtype="float32", always_2d=True)
    except Exception as err:
        raise HttpError(400, f"Couldn't read that audio (use WAV, FLAC, OGG or MP3): {err}")
    wav = wav.mean(axis=1)
    if len(wav) < sr * 2:
        raise HttpError(400, "The recording is too short: use 5-15 seconds of clear speech")
    # Not trimmed: the transcript has to match the audio exactly
    if len(wav) > sr * MAX_REFERENCE_SECONDS:
        raise HttpError(400, f"The recording is too long ({len(wav) / sr:.0f}s): use 5-15 seconds of clear speech")
    return wav, sr


# ---------------------------------------------------------------------------------------------- word timings

def ctc_align(log_probs: np.ndarray, labels: list, blank: int):
    """Viterbi CTC forced alignment: for each label, the frames [start, end) it occupies, or None if impossible"""
    frames, states = log_probs.shape[0], 2 * len(labels) + 1
    if frames < len(labels):
        return None
    ext = np.full(states, blank)
    ext[1::2] = labels
    # A label can follow the one two states back (skipping the blank) unless they're the same letter
    skip = np.zeros(states, dtype=bool)
    skip[3::2] = ext[3::2] != ext[1:-2:2]
    neg = -1e30
    score = np.full(states, neg)
    score[0] = log_probs[0, blank]
    score[1] = log_probs[0, ext[1]]
    back = np.zeros((frames, states), dtype=np.int8)
    for t in range(1, frames):
        step = np.concatenate(([neg], score[:-1]))
        jump = np.where(skip, np.concatenate(([neg, neg], score[:-2])), neg)
        best = np.maximum(score, np.maximum(step, jump))
        back[t] = np.where(best == score, 0, np.where(best == step, 1, 2))
        score = best + log_probs[t, ext]
    state = states - 1 if score[-1] >= score[-2] else states - 2
    if score[state] < neg / 2:
        return None
    path = np.empty(frames, dtype=np.int64)
    for t in range(frames - 1, -1, -1):
        path[t] = state
        state -= int(back[t, state])
    spans = []
    for i in range(len(labels)):
        hits = np.nonzero(path == 2 * i + 1)[0]
        spans.append((int(hits[0]), int(hits[-1]) + 1))
    return spans


class Aligner:
    """Word timings for a line we already know the text of (English letters; other words are interpolated)"""

    def __init__(self, repo: str, device: str):
        from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor
        self.device = device
        self.processor = Wav2Vec2Processor.from_pretrained(repo)
        self.model = Wav2Vec2ForCTC.from_pretrained(repo).to(device).eval()
        vocab = self.processor.tokenizer.get_vocab()
        self.blank = self.processor.tokenizer.pad_token_id
        self.separator = vocab["|"]
        self.letters = {ch: i for ch, i in vocab.items() if len(ch) == 1 and ch != "|"}

    def words(self, wav: np.ndarray, sr: int, text: str) -> list:
        tokens = text.split()
        if not tokens:
            return []
        audio = librosa.resample(wav, orig_sr=sr, target_sr=16000) if sr != 16000 else wav
        values = self.processor(audio, sampling_rate=16000, return_tensors="pt").input_values.to(self.device)
        with torch.inference_mode():
            log_probs = torch.log_softmax(self.model(values).logits[0].float(), dim=-1).cpu().numpy()
        spelled = [[self.letters[ch] for ch in token.upper() if ch in self.letters] for token in tokens]
        labels, owners = [], []
        for i, letters in enumerate(spelled):
            if not letters:
                continue
            if labels:
                labels.append(self.separator)
                owners.append(-1)
            labels.extend(letters)
            owners.extend([i] * len(letters))
        spans = ctc_align(log_probs, labels, self.blank) if labels else None
        if spans is None:
            return []
        ms_per_frame = len(audio) / 16000 / log_probs.shape[0] * 1000
        timed = {}
        for (start, end), owner in zip(spans, owners):
            if owner < 0:
                continue
            first, last = timed.get(owner, (start, end))
            timed[owner] = (min(first, start), max(last, end))
        total_ms = len(audio) / 16
        words = []
        for i, token in enumerate(tokens):
            if i in timed:
                start, end = timed[i]
                words.append({"text": token, "startMs": round(start * ms_per_frame), "endMs": round(end * ms_per_frame)})
            else:
                words.append({"text": token, "startMs": None, "endMs": None})
        # Letters are emitted in short bursts, so let each word run on a little (never into the next one)
        for i, word in enumerate(words):
            if word["endMs"] is None:
                continue
            following = next((w["startMs"] for w in words[i + 1:] if w["startMs"] is not None), total_ms)
            word["endMs"] = max(word["endMs"], min(following, word["endMs"] + 100))
        # Numbers and symbols the aligner can't spell share the gap between their neighbours
        i = 0
        while i < len(words):
            if words[i]["startMs"] is not None:
                i += 1
                continue
            j = i
            while j < len(words) and words[j]["startMs"] is None:
                j += 1
            gap_start = words[i - 1]["endMs"] if i > 0 else 0
            gap_end = words[j]["startMs"] if j < len(words) else total_ms
            step = max(0, gap_end - gap_start) / (j - i)
            for k in range(i, j):
                words[k]["startMs"] = round(gap_start + step * (k - i))
                words[k]["endMs"] = round(gap_start + step * (k - i + 1))
            i = j
        return words


# ---------------------------------------------------------------------------------------------- custom voices

class VoiceLibrary:
    """Your voices: a reference clip and its transcript each, used for cloning"""

    def __init__(self, folder: Path):
        self.folder = folder
        folder.mkdir(parents=True, exist_ok=True)

    def list(self) -> list:
        voices = []
        for meta in sorted(self.folder.glob("*.json")):
            try:
                voices.append(json.loads(meta.read_text(encoding="utf-8")))
            except (OSError, json.JSONDecodeError):
                pass
        return sorted(voices, key=lambda v: v.get("createdAt", ""))

    def get(self, voice_id: str):
        """(info, path of the reference clip), or None"""
        meta, clip = self.folder / f"{voice_id}.json", self.folder / f"{voice_id}.wav"
        if not VOICE_ID.match(voice_id) or not meta.exists() or not clip.exists():
            return None
        return json.loads(meta.read_text(encoding="utf-8")), clip

    def add(self, voice_id: str, name: str, wav: np.ndarray, sr: int, transcript: str, **extra) -> dict:
        if not VOICE_ID.match(voice_id):
            raise HttpError(400, "Voice id: 2-32 lowercase letters, digits or underscores, starting with a letter")
        if voice_id in PRESETS:
            raise HttpError(400, f'"{voice_id}" is a preset voice; pick another id')
        info = {"id": voice_id, "name": name.strip() or voice_id, "transcript": transcript.strip(),
                "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S"), **extra}
        sf.write(self.folder / f"{voice_id}.wav", wav, sr)
        (self.folder / f"{voice_id}.json").write_text(json.dumps(info, indent=2), encoding="utf-8")
        return info

    def delete(self, voice_id: str) -> bool:
        if not VOICE_ID.match(voice_id):
            return False
        found = False
        for ext in ("json", "wav"):
            path = self.folder / f"{voice_id}.{ext}"
            if path.exists():
                path.unlink()
                found = True
        return found


# ---------------------------------------------------------------------------------------------- models on the GPU

class Speaker:
    """The Qwen3-TTS models on the GPU, loaded when first needed. When the next one won't fit, the model used
    longest ago is unloaded (and loaded again from disk when it's next needed)."""

    def __init__(self, device: str, library: VoiceLibrary, budget: float):
        self.device = device
        self.library = library
        # GPU memory this server may use. Other programs' share doesn't count: Windows pages idle apps' GPU memory
        # out, and if it really runs out, loading frees everything else and tries again.
        self.budget = budget
        self.lock = TurnLock()
        self.models = {}
        self.sizes = {}
        self.used = {}
        self.aligner = None
        self.drafts = {}
        self.ready = False
        self.status = "starting"
        self.error = None

    # ---- loading models

    def _unload(self, key: str) -> None:
        log(f"Unloading {MODELS[key].repo} to make room on the GPU")
        del self.models[key]
        gc.collect()
        torch.cuda.empty_cache()

    def _make_room(self, key: str) -> None:
        # The 1.7B models are all about the same size, so one that has never loaded is estimated from the others
        estimate = self.sizes.get(key) or max(self.sizes.values(), default=5e9)
        while torch.cuda.memory_reserved() + estimate > self.budget:
            others = [k for k in self.models if k != key]
            if not others:
                return
            self._unload(min(others, key=lambda k: self.used.get(k, 0)))

    def model(self, key: str):
        """The model for a job, loaded on the GPU (call with the lock held)"""
        self.used[key] = time.time()
        if key in self.models:
            return self.models[key]
        self._make_room(key)
        try:
            return self._load(key)
        except torch.cuda.OutOfMemoryError:
            for other in [k for k in self.models if k != key]:
                self._unload(other)
            gc.collect()
            torch.cuda.empty_cache()
            return self._load(key)

    def _load(self, key: str):
        from faster_qwen3_tts import FasterQwen3TTS
        started, before = time.time(), torch.cuda.memory_reserved()
        self.status = f"loading {MODELS[key].repo}"
        log(f"Loading {MODELS[key].repo} ({MODELS[key].purpose})")
        tts = FasterQwen3TTS.from_pretrained(MODELS[key].repo, device=self.device, dtype=torch.bfloat16)
        # Capture the CUDA graphs and run one short line now, so the first real line isn't seconds slower
        tts.warmup()
        if key == "custom":
            tts.generate_custom_voice(text="Ready.", speaker="ryan", language=LANGUAGE, max_new_tokens=40)
        elif key == "design":
            tts.generate_voice_design(text="Ready.", instruct="A calm voice.", language=LANGUAGE, max_new_tokens=40)
        elif self.library.list():
            info = self.library.list()[0]
            found = self.library.get(info["id"])
            if found:
                tts.generate_voice_clone(text="Ready.", language=LANGUAGE, ref_audio=str(found[1]), ref_text=info.get("transcript", ""),
                                         xvec_only=not info.get("transcript"), max_new_tokens=40)
        self.models[key] = tts
        self.sizes[key] = torch.cuda.memory_reserved() - before
        log(f"Loaded in {time.time() - started:.1f}s ({self.sizes[key] / 1e9:.1f} GB of GPU memory)")
        self.status = "ready"
        return tts

    def warm_up(self) -> None:
        try:
            with self.lock:
                self.model("custom")
                # Custom voices use a second model; load it now so the first line in one doesn't wait
                if self.library.list():
                    self.model("clone")
                self.status = f"loading {MODELS['align'].repo}"
                self.aligner = Aligner(MODELS["align"].repo, self.device)
            self.ready = True
            self.status = "ready"
            log("Ready")
        except Exception as err:
            self.error = f"{type(err).__name__}: {err}"
            self.status = "failed"
            traceback.print_exc()

    def _forget_prompts(self) -> None:
        # The fast wrapper caches each reference clip's prompt by file path; a re-saved voice reuses the path
        clone = self.models.get("clone")
        if clone is not None and hasattr(clone, "_voice_prompt_cache"):
            clone._voice_prompt_cache.clear()

    # ---- jobs

    def _finish(self, wav: np.ndarray, sr: int, text: str, started: float, label: str) -> dict:
        wav = level(wav)
        words = self.aligner.words(wav, sr, text) if self.aligner else []
        duration = len(wav) / sr
        took = time.time() - started
        log(f"{label}: {duration:.1f}s of audio in {took:.1f}s ({duration / max(took, 1e-3):.2f}x real time)")
        return {"audio": base64.b64encode(mp3(wav, sr)).decode(), "durationMs": round(duration * 1000), "words": words, "sampleRate": sr}

    def speak(self, text: str, voice: str, instruct: str) -> dict:
        text = " ".join(text.split())
        if not text:
            raise HttpError(400, "Nothing to say")
        limit = 60 + 12 * len(text.split())
        with self.lock:
            started = time.time()
            if voice in PRESETS:
                tts = self.model("custom")
                wavs, sr = tts.generate_custom_voice(text=text, speaker=voice, language=LANGUAGE, instruct=instruct or None, max_new_tokens=limit)
            else:
                found = self.library.get(voice)
                if not found:
                    raise HttpError(404, f'No voice "{voice}"')
                info, path = found
                transcript = info.get("transcript", "")
                tts = self.model("clone")
                # With a transcript the model continues the reference clip (best likeness); without one it only
                # has the speaker's timbre. Direction for cloned voices is experimental upstream.
                wavs, sr = tts.generate_voice_clone(text=text, language=LANGUAGE, ref_audio=str(path), ref_text=transcript,
                                                    xvec_only=not transcript, instruct=instruct or None, max_new_tokens=limit)
            return self._finish(wavs[0], sr, text, started, f"{voice} [{instruct or 'no direction'}] {text[:40]!r}")

    def design(self, description: str, text: str) -> dict:
        description, text = description.strip(), " ".join((text or DESIGN_SAMPLE).split())
        if not description:
            raise HttpError(400, "Describe the voice")
        with self.lock:
            started = time.time()
            tts = self.model("design")
            wavs, sr = tts.generate_voice_design(text=text, instruct=description, language=LANGUAGE, max_new_tokens=60 + 12 * len(text.split()))
            draft = uuid.uuid4().hex[:12]
            self.drafts[draft] = (level(wavs[0]), sr, text, description)
            while len(self.drafts) > 20:
                self.drafts.pop(next(iter(self.drafts)))
            result = self._finish(wavs[0], sr, text, started, f"design [{description[:40]}]")
        return {**result, "draft": draft, "text": text}

    def keep(self, body: dict) -> dict:
        voice_id, name = str(body.get("id", "")).strip(), str(body.get("name", ""))
        if body.get("draft"):
            draft = self.drafts.get(str(body["draft"]))
            if not draft:
                raise HttpError(404, "That design has expired: design it again")
            wav, sr, text, description = draft
            info = self.library.add(voice_id, name, wav, sr, text, description=description, source="design")
        elif body.get("audio"):
            wav, sr = decode_audio(base64.b64decode(str(body["audio"])))
            info = self.library.add(voice_id, name, level(wav), sr, str(body.get("transcript", "")), source="recording")
        else:
            raise HttpError(400, "Send a design draft or a recording")
        with self.lock:
            self._forget_prompts()
        return info

    def forget(self, voice_id: str) -> bool:
        with self.lock:
            self._forget_prompts()
        return self.library.delete(voice_id)

    def health(self) -> dict:
        return {
            "ok": self.ready,
            "status": self.status,
            "error": self.error,
            "device": torch.cuda.get_device_name(0),
            "models": {key: "loaded" if key in self.models else "not loaded" for key in MODELS} | {"align": "loaded" if self.aligner else "not loaded"},
            "presets": [{"id": key, "name": name, "gender": gender, "description": text} for key, (name, gender, text) in PRESETS.items()],
            "voices": self.library.list(),
        }


# ---------------------------------------------------------------------------------------------- HTTP

def make_handler(speaker: Speaker):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):  # requests are logged by the jobs themselves
            pass

        def _send(self, status: int, body: dict) -> None:
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _body(self) -> dict:
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY:
                raise HttpError(413, "Too large")
            try:
                return json.loads(self.rfile.read(length) or b"{}")
            except json.JSONDecodeError:
                raise HttpError(400, "Expected JSON")

        def _handle(self, route) -> None:
            try:
                self._send(200, route())
            except HttpError as err:
                self._send(err.status, {"error": str(err)})
            except torch.cuda.OutOfMemoryError:
                torch.cuda.empty_cache()
                self._send(507, {"error": "The GPU is out of memory: close other GPU-heavy apps (Unreal, games) and try again"})
            except Exception as err:
                traceback.print_exc()
                self._send(500, {"error": f"{type(err).__name__}: {err}"})

        def _ready(self) -> None:
            if speaker.error:
                raise HttpError(503, f"The voice server failed to start: {speaker.error}")
            if not speaker.ready:
                raise HttpError(503, f"The voice server is still starting ({speaker.status})")

        def do_GET(self):
            if self.path == "/health":
                return self._handle(speaker.health)
            self._send(404, {"error": "Not found"})

        def do_POST(self):
            def speak():
                self._ready()
                body = self._body()
                return speaker.speak(str(body.get("text", "")), str(body.get("voice", "")), str(body.get("instruct") or ""))

            def design():
                self._ready()
                body = self._body()
                return speaker.design(str(body.get("description", "")), str(body.get("text") or ""))

            def keep():
                self._ready()
                return speaker.keep(self._body())

            routes = {"/speak": speak, "/design": design, "/voices": keep}
            if self.path in routes:
                return self._handle(routes[self.path])
            self._send(404, {"error": "Not found"})

        def do_DELETE(self):
            match = re.fullmatch(r"/voices/([a-z0-9_]+)", self.path)
            if not match:
                return self._send(404, {"error": "Not found"})

            def forget():
                if not speaker.forget(match.group(1)):
                    raise HttpError(404, "No such voice")
                return {"deleted": match.group(1)}

            self._handle(forget)

    return Handler


class Server(ThreadingHTTPServer):
    # On Windows, SO_REUSEADDR lets a second copy bind the same port and quietly take some of the requests,
    # so claim the port exclusively there: a second copy then fails to start instead
    allow_reuse_address = sys.platform != "win32"

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Bot Party's local voice server (Qwen3-TTS)")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--voices", type=Path, default=root / "data" / "content" / "voices", help="folder for custom voices")
    parser.add_argument("--gpu-gb", type=float, default=0, help="GPU memory the server may use (default: all but 1.2 GB)")
    args = parser.parse_args()
    # Logs include the lines being spoken; Windows consoles would otherwise choke on characters outside their code page
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")

    if not torch.cuda.is_available():
        sys.exit("The voice server needs an NVIDIA GPU with CUDA (PyTorch can't see one).")
    torch.backends.cuda.matmul.allow_tf32 = True
    total = torch.cuda.get_device_properties(0).total_memory
    budget = args.gpu_gb * 1e9 if args.gpu_gb > 0 else total - 1.2e9
    speaker = Speaker("cuda", VoiceLibrary(args.voices), budget)
    try:
        server = Server(("127.0.0.1", args.port), make_handler(speaker))
    except OSError:
        sys.exit(f"Port {args.port} is already in use. Is the voice server already running? "
                 "(To run another copy, pass --port and point QWEN_TTS_URL at it.)")
    log(f"Listening on http://127.0.0.1:{args.port} (custom voices in {args.voices}; up to {budget / 1e9:.1f} of {total / 1e9:.1f} GB of GPU memory)")
    threading.Thread(target=speaker.warm_up, daemon=True).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
