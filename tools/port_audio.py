#!/usr/bin/env python3
"""
port_audio.py - Bring the sounds of the iOS game (Zylon Defenders) to the web version, and prove they match

Browsers cannot be relied on to play the .aif, .aiff and .m4a files of the original, so the game loads MP3s.

Usage:
    python tools/port_audio.py check   --source <ZylonDefenders/zylons>
    python tools/port_audio.py convert --source <ZylonDefenders/zylons> [--only name,name] [--all]

check     Decodes every original and its MP3 and compares the sound itself: length, loudness and
          waveform, left and right apart, as a browser plays them. Changes nothing.
convert   Converts what is missing or does not match, then checks it. --all converts everything again.
          MP3 originals are copied untouched, because encoding them twice would lose quality.

Options:
    --source DIR    Folder with the original files. Or set ZYLON_AUDIO_SOURCE
    --target DIR    Folder with the MP3s (default: public/audio of this repository)

Exit code: 0 everything matches, 1 something does not, 2 the comparison could not run.

When the original has a sound in two formats, the first of .aiff, .aif, .m4a, .mp3 counts. That matters
for photon_sound only: its .m4a and .mp3 are different sounds, and the iOS game loads the .m4a.

Requirements: Python 3.9+, numpy, ffmpeg and ffprobe
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

try:
    import numpy as np
except ImportError:
    np = None

FORMATS = [".aiff", ".aif", ".m4a", ".mp3"]  # Best first. The order also decides between two originals
RATE = 22050  # For comparing only. Speech and effects have little above 11 kHz
MAX_SHIFT = 0.15  # Seconds. MP3 encoders add a little silence at the start
MAX_LENGTH_DIFFERENCE = 0.1  # Seconds
MIN_LIKENESS = 0.95  # 1 is the same waveform, 0 is unrelated
MAX_LOUDNESS_DIFFERENCE = 1.0  # dB

DEFAULT_TARGET = Path(__file__).resolve().parent.parent / "public" / "audio"


class CannotRun(Exception):
    pass


@dataclass
class Sound:
    samples: "np.ndarray"  # One row for the left and one for the right

    @property
    def seconds(self) -> float:
        return self.samples.shape[1] / RATE


def web_name(original: Path) -> str:
    """'alpha 2.m4a' is alpha_2 in the web version"""
    return original.stem.replace(" ", "_")


def find_originals(source: Path) -> dict:
    found = {}
    for path in sorted(source.iterdir()):
        if path.suffix.lower() not in FORMATS:
            continue
        rival = found.get(web_name(path))
        if rival is None or FORMATS.index(path.suffix.lower()) < FORMATS.index(rival.suffix.lower()):
            found[web_name(path)] = path
    return found


def run(command: list) -> bytes:
    done = subprocess.run([str(c) for c in command], stdin=subprocess.DEVNULL, capture_output=True)
    if done.returncode != 0:
        raise ValueError(done.stderr.decode(errors="replace").strip().splitlines()[-1:] or "ffmpeg failed")
    return done.stdout


def decode(path: Path) -> Sound:
    info = json.loads(run(["ffprobe", "-v", "error", "-select_streams", "a:0",
                           "-show_entries", "stream=channels", "-of", "json", path]))
    if not info.get("streams"):
        raise ValueError("no sound in the file")
    raw = run(["ffmpeg", "-v", "error", "-i", path, "-map", "0:a:0", "-ar", RATE, "-f", "f32le", "-"])
    samples = np.frombuffer(raw, dtype="<f4").reshape(-1, info["streams"][0]["channels"]).T
    if len(samples) > 2:
        raise ValueError(f"{len(samples)} channels")
    # A browser plays a mono sound equally loud from both sides. ffmpeg would make it quieter
    return Sound(np.repeat(samples, 2, axis=0) if len(samples) == 1 else samples)


def loudness(samples) -> float:
    """Mean level in dB"""
    return 20 * float(np.log10(max(np.sqrt(np.mean(np.square(samples, dtype="f8"))), 1e-9)))


def likeness(a, b) -> float:
    """Highest normalised correlation of two waveforms, allowing for a small shift in time"""
    if len(a) == 0 or len(b) == 0:
        return 0.0
    size = 1 << (len(a) + len(b)).bit_length()
    product = np.fft.irfft(np.fft.rfft(a, size) * np.conj(np.fft.rfft(b, size)), size)
    shift = int(MAX_SHIFT * RATE)
    nearby = np.concatenate([product[:shift + 1], product[-shift:]])
    scale = float(np.sqrt(np.sum(np.square(a, dtype="f8")) * np.sum(np.square(b, dtype="f8"))))
    return float(nearby.max()) / scale if scale > 0 else 0.0


def differences(original: Path, ported: Path) -> list:
    """What is wrong with the ported file. Empty when it matches"""
    if not ported.exists():
        return ["missing"]
    theirs = decode(original)
    try:
        ours = decode(ported)
    except ValueError as error:
        return [f"cannot be decoded: {error}"]
    problems = []
    if abs(ours.seconds - theirs.seconds) > MAX_LENGTH_DIFFERENCE:
        problems.append(f"length {ours.seconds:.2f} s, not {theirs.seconds:.2f} s")
    alike = min(likeness(a, b) for a, b in zip(theirs.samples, ours.samples))
    if alike < MIN_LIKENESS:
        problems.append(f"different sound (likeness {alike:.2f}, at least {MIN_LIKENESS} needed)")
    louder = loudness(ours.samples) - loudness(theirs.samples)
    if abs(louder) > MAX_LOUDNESS_DIFFERENCE:
        problems.append(f"{abs(louder):.1f} dB too {'loud' if louder > 0 else 'quiet'}")
    return problems


def convert(original: Path, ported: Path) -> None:
    # Written beside the target first, so that a failure does not leave half a file in the game
    draft = ported.with_name(ported.stem + ".part.mp3")
    try:
        if original.suffix.lower() == ".mp3":
            shutil.copyfile(original, draft)
        else:
            run(["ffmpeg", "-v", "error", "-y", "-i", original, "-map", "0:a:0", "-map_metadata", "-1",
                 "-c:a", "libmp3lame", "-q:a", "2", "-fflags", "+bitexact", "-flags:a", "+bitexact", draft])
        os.replace(draft, ported)
    finally:
        draft.unlink(missing_ok=True)


def main(arguments=None) -> int:
    parser = argparse.ArgumentParser(description="Port the sounds of the iOS game and compare them with the originals")
    parser.add_argument("action", choices=["check", "convert"])
    parser.add_argument("--source", type=Path, default=os.environ.get("ZYLON_AUDIO_SOURCE"))
    parser.add_argument("--target", type=Path, default=DEFAULT_TARGET)
    parser.add_argument("--only", help="names without extension, separated by commas")
    parser.add_argument("--all", action="store_true", help="convert files that already match too")
    options = parser.parse_args(arguments)

    if np is None:
        raise CannotRun("numpy is not installed: pip install numpy")
    for tool in ("ffmpeg", "ffprobe"):
        if shutil.which(tool) is None:
            raise CannotRun(f"{tool} is not installed")
    if not options.source or not Path(options.source).is_dir():
        raise CannotRun("--source must name the folder with the original sounds (zylons in ZylonDefenders)")
    if not options.target.is_dir():
        raise CannotRun(f"There is no folder {options.target}")

    originals = find_originals(Path(options.source))
    if not originals:
        raise CannotRun(f"No sounds in {options.source}")
    if options.only:
        wanted = options.only.split(",")
        unknown = [name for name in wanted if name not in originals]
        if unknown:
            raise CannotRun(f"The original has no {', '.join(unknown)}")
        originals = {name: originals[name] for name in wanted}

    def handle(item):
        name, original = item
        ported = options.target / f"{name}.mp3"
        problems = differences(original, ported)
        if options.action == "convert" and (problems or options.all):
            convert(original, ported)
            left = differences(original, ported)
            return name, original, left, "converted" if not left else "converted, but still differs"
        return name, original, problems, "ok" if not problems else "differs"

    with ThreadPoolExecutor(max_workers=min(6, os.cpu_count() or 1)) as workers:
        results = list(workers.map(handle, sorted(originals.items())))

    for name, original, problems, outcome in results:
        if outcome != "ok":
            print(f"{outcome}: {name}.mp3, from {original.name}" + (": " + "; ".join(problems) if problems else ""))
    if not options.only:
        for path in sorted(options.target.glob("*.mp3")):
            if path.stem not in originals:
                print(f"note: {path.name} has no original")
    wrong = sum(1 for _, _, problems, _ in results if problems)
    print(f"{len(results)} sounds compared, {len(results) - wrong} match, {wrong} do not")
    return 1 if wrong else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (CannotRun, OSError, ValueError) as problem:
        print(f"Nothing was decided: {problem}", file=sys.stderr)
        sys.exit(2)
