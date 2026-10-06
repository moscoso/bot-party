"""The Hugging Face models the voice server uses (override the repos with environment variables)."""

import os
from dataclasses import dataclass
from typing import List, Optional


@dataclass(frozen=True)
class Model:
    repo: str
    purpose: str
    # Only needed for custom voices (designing and cloning)
    core: bool = True
    # Files to download; None = the whole repository
    files: Optional[List[str]] = None


MODELS = {
    "custom": Model(os.environ.get("QWEN_TTS_CUSTOM_MODEL", "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice"), "9 preset voices with emotion instructions"),
    "align": Model(os.environ.get("QWEN_TTS_ALIGN_MODEL", "facebook/wav2vec2-base-960h"), "word timings for lip sync",
                   files=["*.json", "*.txt", "model.safetensors"]),
    "clone": Model(os.environ.get("QWEN_TTS_CLONE_MODEL", "Qwen/Qwen3-TTS-12Hz-1.7B-Base"), "speaks in custom voices", core=False),
    "design": Model(os.environ.get("QWEN_TTS_DESIGN_MODEL", "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign"), "designs voices from a description", core=False),
}
