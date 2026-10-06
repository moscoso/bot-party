"""
Download the models the voice server uses into the Hugging Face cache (once; later runs only check them).

    npm run tts:setup        (or: .venv/Scripts/python download_models.py [--core])

--core skips the two models that are only needed for custom voices (designing and cloning).
"""

import sys

from huggingface_hub import snapshot_download

from models import MODELS


def main() -> None:
    core_only = "--core" in sys.argv
    for model in MODELS.values():
        if core_only and not model.core:
            continue
        path = snapshot_download(model.repo, allow_patterns=model.files)
        print(f"{model.repo}: {path}", flush=True)


if __name__ == "__main__":
    main()
