"""Download only the optional public model weights, with fixed hashes. No songs are sent."""

import argparse
import concurrent.futures
import hashlib
from pathlib import Path
import tempfile
import time
import urllib.request

# Loaded from a sibling file with an explicit path, even in isolated Python mode.
import runpy

studio = runpy.run_path(str(Path(__file__).with_name("studio.py")))
D = studio["MODELS"]
AVAILABLE = {
    "separate": (
        "hdemucs_high_trained.pt",
        334697255,
        "https://download.pytorch.org/torchaudio/models/hdemucs_high_trained.pt",
    ),
    "align": (
        "mms_fa.pt",
        1262047414,
        "https://dl.fbaipublicfiles.com/mms/torchaudio/ctc_alignment_mling_uroman/model.pt",
    ),
}


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as data:
        for block in iter(lambda: data.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def fetch(name):
    filename, expected, url = AVAILABLE[name]
    path = D / filename
    D.mkdir(parents=True, exist_ok=True)
    check = studio["PINNED"][filename]
    if path.exists():
        if path.stat().st_size == expected and digest(path) == check:
            print("Ready:", filename)
            return
        raise RuntimeError(
            "An existing model differs from the pinned version; it was not overwritten"
        )
    chunk = 8 * 1024 * 1024
    cache = D / (filename + ".parts")
    cache.mkdir(exist_ok=True)

    def part(start):
        end = min(start + chunk, expected) - 1
        target = cache / (str(start) + ".part")
        if target.is_file() and target.stat().st_size == end - start + 1:
            return target
        for attempt in range(4):
            try:
                request = urllib.request.Request(url, headers={"Range": f"bytes={start}-{end}"})
                with urllib.request.urlopen(request, timeout=100) as res:
                    if (
                        res.status != 206
                        or res.headers.get("Content-Range") != f"bytes {start}-{end}/{expected}"
                    ):
                        raise ValueError("Unexpected range response from model source")
                    data = res.read(chunk + 1)
                if len(data) != end - start + 1:
                    raise ValueError("Unexpected model chunk size")
                target.write_bytes(data)
                return target
            except Exception:
                if attempt == 3:
                    raise
                time.sleep(2 + attempt * 2)

    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        chunks = list(pool.map(part, range(0, expected, chunk)))
    with tempfile.NamedTemporaryFile(dir=D, delete=False) as tmp:
        for segment in chunks:
            tmp.write(segment.read_bytes())
    pending = Path(tmp.name)
    try:
        if digest(pending) != check:
            raise ValueError("Model digest mismatch")
        if path.exists():
            raise ValueError("A model already exists")
        pending.rename(path)
    finally:
        if pending.exists():
            pending.unlink()
    for c in chunks:
        c.unlink()
    cache.rmdir()
    print("Ready:", filename)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("tasks", nargs="+", choices=sorted(AVAILABLE))
    for task in parser.parse_args().tasks:
        fetch(task)
