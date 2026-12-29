"""Run one cached faster-whisper model per process from the repository root."""
import re
import statistics
import subprocess
import sys
import time
from faster_whisper import WhisperModel


def distance(reference, actual):
    words = lambda text: re.findall(r"\w+", text.casefold())
    expected, heard = words(reference), words(actual)
    row = list(range(len(heard) + 1))
    for i, word in enumerate(expected, 1):
        nxt = [i]
        for j, candidate in enumerate(heard, 1):
            nxt.append(min(row[j]+1, nxt[-1]+1, row[j-1]+(word != candidate)))
        row = nxt
    return row[-1], len(expected)


def vram():
    try:
        return subprocess.check_output(["nvidia-smi", "--query-gpu=memory.used",
                                        "--format=csv,noheader,nounits"], text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        return "unavailable"


name, device = sys.argv[1:]
print(name, device, "GPU MiB before", vram(), flush=True)
model = WhisperModel(name, device=device, compute_type="int8_float16" if device == "cuda" else "int8",
                     cpu_threads=4, local_files_only=True)
for lang, path, reference in [
    ("en", ".runtime/english-test.wav", "Hello, my name is Bao. I am learning English."),
    ("de", ".runtime/de-hallo.ogg", "Hallo"),
]:
    times = []
    for _ in range(4):
        start = time.perf_counter()
        segments, _ = model.transcribe(path, language=lang, beam_size=1,
                                       vad_filter=True, condition_on_previous_text=False)
        transcript = " ".join(s.text.strip() for s in segments)
        times.append(round(1000*(time.perf_counter()-start)))
    print(lang, transcript, "errors/words", distance(reference, transcript),
          "warm median ms", statistics.median(times[1:]), "GPU MiB", vram(), flush=True)
