"""Optional local preparation for personally supplied media. No network I/O."""

from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
MODELS = Path(os.environ.get("FUFUKARA_MODELS", Path.home() / ".cache/fufukara/models"))
FFMPEG = os.environ.get("FFMPEG", "ffmpeg")
PRIVATE = getattr(subprocess, "CREATE_NO_WINDOW", 0)
PINNED = {
    "hdemucs_high_trained.pt": "a004b2790d73ffeaa535db458a1a79b539dfdbafbccc31f275d07e632ebd7816",
    "mms_fa.pt": "20ef12963ab4924bef49ac4fc7f58ad5da2ee43b2c11bc8c853c9b90ecdbc680",
}


def output(value: Any) -> None:
    sys.stdout.buffer.write(
        (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    )


def cmd(args, data=None) -> bytes:
    result = subprocess.run(args, input=data, capture_output=True, creationflags=PRIVATE)
    if result.returncode:
        raise ValueError(result.stderr.decode("utf-8", "replace")[-500:])
    return result.stdout


def engine(target):
    import torch
    import torchaudio

    torch.set_num_threads(min(6, os.cpu_count() or 2))
    device = target if target != "auto" else ("cuda" if torch.cuda.is_available() else "cpu")
    return torch, torchaudio, device


def load_weights(name, torch):
    file = MODELS / name
    if not file.is_file():
        raise ValueError(f"缺少本地模型 {file}。可按 references/audio.md 初始化。")
    with file.open("rb") as f:
        checksum = hashlib.sha256()
        for block in iter(lambda: f.read(1024 * 1024), b""):
            checksum.update(block)
        if checksum.hexdigest() != PINNED[name]:
            raise ValueError(f"{name} 与记录的官方模型不符，已停止。")
        f.seek(0)
        return torch.load(f, map_location="cpu", weights_only=True)


def decoded(path: Path, rate: int, channels: int, torch):
    if not path.is_file():
        raise ValueError("找不到本地音频")
    probe = cmd(
        [
            os.environ.get("FFPROBE", "ffprobe"),
            "-v",
            "error",
            "-protocol_whitelist",
            "file,pipe",
            "-show_entries",
            "format=duration",
            "-of",
            "csv=p=0",
            str(path.resolve()),
        ]
    )
    duration = float(probe.strip())
    if not 0.2 < duration <= 1200:
        raise ValueError("按单曲处理，支持 0.2 秒至 20 分钟的音频")
    pcm = cmd(
        [
            FFMPEG,
            "-v",
            "error",
            "-nostdin",
            "-xerror",
            "-protocol_whitelist",
            "file,pipe",
            "-i",
            str(path.resolve()),
            "-vn",
            "-map",
            "0:a:0",
            "-ar",
            str(rate),
            "-ac",
            str(channels),
            "-f",
            "f32le",
            "pipe:1",
        ]
    )
    return torch.frombuffer(bytearray(pcm), dtype=torch.float32).view(-1, channels).T.contiguous()


def save_audio(path: Path, samples, rate: int, wav=False):
    codec = ["-c:a", "pcm_s16le"] if wav else ["-c:a", "libmp3lame", "-q:a", "2"]
    peak = float(samples.abs().max())
    samples = (samples / max(1, peak / 0.985)).T.contiguous()
    cmd(
        [
            FFMPEG,
            "-loglevel",
            "error",
            "-nostdin",
            "-n",
            "-f",
            "f32le",
            "-ac",
            str(samples.size(1)),
            "-ar",
            str(rate),
            "-i",
            "pipe:0",
            *codec,
            str(path.resolve()),
        ],
        samples.numpy().tobytes(),
    )


def separate(source: Path, dest: Path, target: str):
    torch, ta, device = engine(target)
    bundle = ta.pipelines.HDEMUCS_HIGH_MUSDB_PLUS
    rate = bundle.sample_rate
    if (dest / "instrumental.mp3").exists() or (dest / "vocals.wav").exists():
        raise ValueError("目标文件已存在，请选择另一个输出目录")
    model = bundle._model_factory_func()
    model.load_state_dict(load_weights("hdemucs_high_trained.pt", torch))
    model = model.eval().to(device)
    mix = decoded(source, rate, 2, torch)
    avg = mix.mean(0)
    sigma = avg.std().clamp_min(1e-6)
    mu = avg.mean()
    x = (mix - mu) / sigma
    frames = x.size(1)
    # Fixed 8s windows, 1.5s overlap. Normalize weights for the first/last partial window.
    width = 8 * rate
    overlap = 3 * rate // 2
    vocal = torch.zeros_like(x)
    weights = torch.zeros(frames)
    ramp = torch.linspace(0, 1, overlap)
    with torch.inference_mode():
        for start in range(0, frames, width - overlap):
            end = min(frames, start + width)
            count = end - start
            chunk = torch.nn.functional.pad(x[:, start:end], (0, width - count))
            stem = model(chunk[None].to(device))[0, model.sources.index("vocals"), :, :count].cpu()
            fade = torch.ones(count)
            if start > 0:
                fade[: min(overlap, count)] *= ramp[: min(overlap, count)]
            if end < frames:
                fade[-overlap:] *= ramp.flip(0)
            vocal[:, start:end] += stem * fade
            weights[start:end] += fade
            if end >= frames:
                break
    vocal = (vocal / weights.clamp_min(1e-6)) * sigma
    residual = mix - vocal
    dest.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest) as td:
        temp = Path(td)
        save_audio(temp / "instrumental.mp3", residual, rate)
        save_audio(temp / "vocals.wav", vocal, rate, True)
        for name in ["instrumental.mp3", "vocals.wav"]:
            (temp / name).rename(dest / name)
    output(
        dict(
            device=device,
            durationMs=round(frames * 1000 / rate),
            origin="separated",
            instrumental=str(dest / "instrumental.mp3"),
            vocals=str(dest / "vocals.wav"),
            vocalRms=round(float(vocal.square().mean().sqrt()), 5),
        )
    )


def get_rows(path: Path):
    cli = ROOT / "runtime/cli.mjs"
    if cli.exists():
        args = ["node", str(cli)]
    else:
        base = ROOT.parents[1]
        args = ["node", str(base / "node_modules/tsx/dist/cli.mjs"), str(base / "tools/cli.ts")]
    return json.loads(cmd([*args, "units", str(path.resolve())]))


def normalize_token(text: str) -> str:
    normalized = re.sub("[^a-z]", "", text.lower())
    if not normalized:
        raise ValueError("对齐前请为每个音写出可发声的拉丁字母读音，不要给标点单独打点")
    return normalized


def emissions(wave, rate, model, device, torch):
    # Keep local context around 15s blocks; discard the margins before alignment.
    length = wave.size(-1)
    window = rate * 15
    context = rate * 2
    blocks = []
    for start in range(0, length, window):
        lo = max(0, start - context)
        hi = min(length, start + window + context)
        raw = wave[:, lo:hi]
        if raw.size(1) < rate // 2:
            raw = torch.nn.functional.pad(raw, (0, rate // 2 - raw.size(1)))
        raw = torch.nn.functional.layer_norm(raw, raw.shape)
        y = model(raw.to(device))[0][0].float().log_softmax(-1).cpu()
        left = round((start - lo) / 320)
        count = round(min(window, length - start) / 320)
        blocks.append(y[left : left + count])
    return torch.cat(blocks)


def align(source: Path, draft: Path, dest: Path, target: str):
    if dest.exists():
        raise ValueError("输出已存在，请换文件名")
    rows = get_rows(draft)
    original = json.loads(draft.read_text(encoding="utf-8-sig"))
    if original["song"]["timing"] == "word":
        raise ValueError("已有逐字时间，保留现有轴。若有错位，请先核对版本与偏移")
    torch, ta, device = engine(target)
    pipeline = ta.pipelines.MMS_FA
    sr = pipeline.sample_rate
    wave = decoded(source, sr, 1, torch)
    if wave.square().mean().sqrt() < 0.0002:
        raise ValueError("检测到静音，不输出时间轴")
    weights = load_weights("mms_fa.pt", torch)
    for k in ("aux.weight", "aux.bias"):
        weights[k] = torch.cat((weights[k][:1], weights[k][4:]))
    model = ta.models.wav2vec2_model(**pipeline._params)
    model.load_state_dict(weights)
    model.eval().to(device)
    tokenizer = pipeline.get_tokenizer()
    aligner = pipeline.get_aligner()
    timed = original["song"]["timing"] == "line"
    with torch.inference_mode():
        scores = emissions(wave, sr, model, device, torch)
        ms_per_frame = 1000 * wave.size(-1) / sr / scores.size(0)
        report = []

        def match(group, start, end):
            start = max(0, round(start / ms_per_frame))
            end = min(len(scores), round(end / ms_per_frame))
            if start >= end:
                raise ValueError("歌词窗口超出人声，请核对版本")
            labels = [normalize_token(u["read"]) for line in group for u in line["units"]]
            spans = aligner(scores[start:end], tokenizer(labels))
            if len(spans) != len(labels):
                raise ValueError("对齐结果有缺字")
            cursor = 0
            for line in group:
                unit_spans = spans[cursor : cursor + len(line["units"])]
                starts = [round((start + span[0].start) * ms_per_frame) for span in unit_spans]
                ends = [round((start + span[-1].end) * ms_per_frame) for span in unit_spans]
                quality = [sum(a.score for a in span) / len(span) for span in unit_spans]
                at = starts[0]
                tail = ends[-1]
                score = sum(quality) / len(quality)
                review = (
                    score < 0.48
                    or min(quality) < 0.025
                    or any(b - a > 1650 for a, b in zip(starts, starts[1:]))
                )
                report.append(
                    {
                        "id": line["id"],
                        "times": starts,
                        "ends": ends,
                        "end": tail,
                        "score": round(score, 4),
                        "review": review,
                    }
                )
                cursor += len(unit_spans)

        if timed:
            for row in rows:
                match([row], row["at"], row["end"])
        else:
            # Whole-song alignment has quadratic space cost; reject inputs beyond a practical limit.
            if sum(len(u["read"]) for r in rows for u in r["units"]) * len(scores) > 35000000:
                raise ValueError("整曲一次对齐过长，请先提供分段或行级时间")
            match(rows, 0, len(scores) * ms_per_frame)
    ordered = [[row["id"], row["text"], [u["read"] for u in row["units"]]] for row in rows]
    key = hashlib.sha256(
        json.dumps(ordered, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    result = {
        "format": "fufukara-alignment-proposal",
        "version": 1,
        "songId": original["song"]["id"],
        "key": key,
        "revision": original["song"]["revision"],
        "duration": round(wave.size(-1) * 1000 / sr),
        "engine": "MMS_FA",
        "lines": report,
        "review": [x["id"] for x in report if x["review"]],
    }
    dest.parent.mkdir(exist_ok=True, parents=True)
    with dest.open("x", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    output(
        {
            "device": device,
            "file": str(dest),
            "review": result["review"],
            "note": "时间仅为候选，听过疑点再写入草稿。未改原文件。",
        }
    )


def main():
    ap = argparse.ArgumentParser(description="fufukara · local audio preparation")
    ap.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto")
    subs = ap.add_subparsers(dest="cmd", required=True)
    p = subs.add_parser("separate")
    p.add_argument("source", type=Path)
    p.add_argument("output_dir", type=Path)
    p = subs.add_parser("align")
    p.add_argument("vocals", type=Path)
    p.add_argument("draft", type=Path)
    p.add_argument("out", type=Path)
    subs.add_parser("doctor")
    args = ap.parse_args()
    if args.cmd == "doctor":
        torch, ta, d = engine(args.device)
        output(
            {
                "torch": torch.__version__,
                "torchaudio": ta.__version__,
                "device": d,
                "models": {f: (MODELS / f).exists() for f in PINNED},
            }
        )
    elif args.cmd == "separate":
        separate(args.source, args.output_dir, args.device)
    else:
        align(args.vocals, args.draft, args.out, args.device)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        sys.stderr.buffer.write(("fufukara studio · " + str(e) + "\n").encode("utf-8"))
        sys.exit(1)
