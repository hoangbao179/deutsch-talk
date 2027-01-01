"""Offline V2.3.1 lab benchmark. Only public corpus and synthetic fixtures."""
import json
import os
from pathlib import Path
import sys
import tarfile
import time
from urllib.request import Request, urlopen

import engine
os.environ.update(HF_HUB_OFFLINE="1", OPENPRONOUNCE_DEVICE="cpu",
                  OPENPRONOUNCE_PHONEME_MODEL=str(engine.MODEL),
                  OMP_NUM_THREADS="2", MKL_NUM_THREADS="2", OPENBLAS_NUM_THREADS="1")

import numpy as np
import psutil


def corpus():
    with tarfile.open(".runtime/speechocean.tar.gz", "r:gz") as archive:
        def read(name):
            return archive.extractfile("speechocean762/" + name).read()
        ages = dict(line.split() for line in read("test/spk2age").decode().splitlines())
        labels = json.loads(read("resource/scores.json"))
        selected = {}
        for line in sorted(read("test/wav.scp").decode().splitlines()):
            key, path = line.split()
            speaker = path.split("/")[1][7:]
            selected.setdefault(speaker, (key, path))
        return [(key, int(ages[s]), labels[key]["total"]*10, labels[key]["text"], read(path))
                for s, (key, path) in selected.items()]


def synth(text):
    req = Request("http://127.0.0.1:8002/synthesize",
                  json.dumps(dict(text=text, voice="af_bella")).encode(),
                  {"Content-Type": "application/json"})
    with urlopen(req, timeout=30) as response:
        return response.read()


def cases():
    with tarfile.open(".runtime/speechocean.tar.gz", "r|gz") as archive:
        bear = next(archive.extractfile(m).read() for m in archive if m.name.endswith("/000010011.WAV"))
    dev = Path(".runtime/OpenPronounce/assets/developer.wav").read_bytes()
    for audio, refs in [
        (bear, ["we call it bear", "we call it bare", "we call it pear", "we call it",
                "we call it a bear", "we call it bear now", "she wants more milk"]),
        (dev, ["hello I am a developer", "hello I am a designer", "hello I am a doctor",
               "hello I am developer", "yellow eye yam uh develops", "please close the kitchen window"])
    ]:
        for ref in refs:
            yield ref, audio
    for left, right in [("ship", "sheep"), ("think", "sink"), ("rice", "lice"),
                        ("live", "leave"), ("fifteen", "fifty")]:
        base = "Please say the word "
        audio = synth(base + left)
        yield base + left, audio
        yield base + right, audio


def run(mode, rows):
    import torch
    import openpronounce as op
    torch.set_num_threads(2)
    torch.set_grad_enabled(False)
    if mode == "D":
        # Load the verified local snapshot only. No external TTS or hub calls.
        speech = op.speech
        load = speech._load_models
        speech._load_models = lambda name: load(str(Path(".runtime/full960").resolve()))
    proc = psutil.Process()
    for key, age, target, text, audio in rows:
        before = time.perf_counter()
        cpu = sum(proc.cpu_times()[:2])
        x = engine.decode(audio)
        if mode in ("A", "D"):
            options = (dict(reference_audio=engine.decode(synth(text))) if mode == "D"
                       else dict(acoustic=False, transcription=False, prosody=False))
            r = op.assess(x, text, **options)
            words = r["differences"].get("words", [])
            ok = r["reliable"] and words and not any(w.get("missing") for w in words)
            score = r["scores"]["total"] if ok and r["scores"] else None
            status, changes = r["reasons"], []
        else:
            r = engine.assess(x, text, cross_check=mode == "C")
            score, status = r["scores"].get("overall"), r["assessmentStatus"]
            changes = r["contentMatch"]["changes"]
        dt = time.perf_counter()-before
        print(json.dumps(dict(mode=mode, key=key, age=age, target=target, score=score,
                              status=status, changes=changes, ms=round(1000*dt),
                              cpu=round(100*(sum(proc.cpu_times()[:2])-cpu)/dt),
                              rss=round(proc.memory_info().rss/1048576))), flush=True)


if __name__ == "__main__":
    rows = corpus() if "corpus" in sys.argv else [(t, None, None, t, a) for t, a in cases()]
    for mode in sys.argv[1]:
        run(mode, rows)
