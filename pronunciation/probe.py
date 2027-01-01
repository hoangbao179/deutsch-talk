"""Probe the running loopback worker with public fixtures. No audio or responses saved."""
import io
import json
import wave
from urllib.parse import quote
from urllib.request import Request, urlopen

import numpy as np
from engine import decode
from regression import cases


def assess(x, text, original=None):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as f:
        f.setparams((1, 2, 16000, 0, "NONE", ""))
        f.writeframes((x.clip(-1, 1)*32767).astype("<i2").tobytes())
    headers = {"X-Lingua": "1", "X-Reference": quote(text), "X-Language": "en",
               "X-Mode": "free-speech" if original else "read-aloud",
               "X-Original": quote(original or "")}
    request = Request("http://127.0.0.1:8003/assess", buffer.getvalue(), headers)
    with urlopen(request, timeout=85) as response:
        return json.load(response)


if __name__ == "__main__":
    from pathlib import Path
    x = decode(Path(".runtime/OpenPronounce/assets/developer.wav").read_bytes())
    ref = "Hello I am a developer"
    for before, after in [(0, 0), (2, 0), (6, 0), (12, 0), (0, 2), (0, 6), (0, 12), (6, 6)]:
        r = assess(np.pad(x, (before*16000, after*16000)), ref, ref)
        assert r["contentMatch"]["source"] == "conversation"
        assert r["reliable"] and r["words"][-1]["startMs"] >= before*1000
        print(before, after, r["scores"]["overall"], r["audioQuality"]["trimmedMs"],
              r["words"][-1]["startMs"])
    for y, issue in [(np.zeros(32000), "silent"), (np.ones(32000), "clipped"),
                     (np.random.default_rng(4).normal(0, .05, 32000), "noisy"),
                     (x*.0001, "silent")]:
        r = assess(y, ref)
        assert not r["scores"] and issue in r["reasons"], r["reasons"]
    r = assess(x[-16000:], "developer")
    assert not r["scores"] and "single" in r["reasons"]
    print("single", r["assessmentStatus"], len(r["words"]))
    for text in ("I'm taking 2 books home", "I will be there at five"):
        from regression import synth
        r = assess(decode(synth(text)), text)
        print(text, r["assessmentStatus"], r["scores"].get("overall"))
    for text, data in cases():
        r = assess(decode(data), text)
        assert r["policy"] == "2.3.1"
        assert r["contentMatch"]["source"] == "whisper"
        print(text, r["assessmentStatus"], r["scores"].get("overall"))
