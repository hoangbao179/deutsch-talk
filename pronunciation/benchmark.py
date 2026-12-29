"""Run against local services with synthetic data only. No recordings saved."""
import io
import json
import subprocess
import time
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

import numpy as np
import psutil
from engine import decode

config = dict(line.split("=", 1) for line in Path(".env").read_text(encoding="utf-8-sig").splitlines()
              if "=" in line and not line.startswith("#"))
lab = config.get("PRONUNCIATION_URL", "http://127.0.0.1:8003")
tts = config.get("TTS_URL", "http://127.0.0.1:8002")
web = "http://127.0.0.1:" + config.get("PORT", "31789")
assert all(url.startswith("http://127.0.0.1:") for url in (lab, tts, web))
owner = psutil.Process(json.loads(Path(".runtime/pronunciation.json").read_bytes())["pid"])
sentence = "What would you like to talk about today?"


def request(url, data=None, **headers):
    with urlopen(Request(url, data, {"X-Lingua": "1", "X-Demo-Request": "1", **headers}), timeout=90) as r:
        return r.read()


def synth(text, voice="af_bella"):
    return request(tts+"/synthesize", json.dumps(dict(text=text, voice=voice)).encode(),
                   **{"Content-Type": "application/json"})


def wav(pcm):
    f = io.BytesIO()
    with wave.open(f, "wb") as w:
        w.setparams((1, 2, 16000, 0, "NONE", ""))
        w.writeframes((np.clip(pcm, -1, 1)*32767).astype("<i2").tobytes())
    return f.getvalue()


def measure():
    procs = [owner, *owner.children(recursive=True)]
    return (round(sum(p.memory_info().rss for p in procs)/1048576),
            sum(sum(p.cpu_times()[:2]) for p in procs))


def gpu():
    try:
        return subprocess.check_output(["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"]).strip()
    except (OSError, subprocess.SubprocessError):
        return None


def score(data, text):
    return json.loads(request(lab+"/assess", data, **{"X-Reference": quote(text), "X-Language": "en",
                                                      "X-Mode": "read-aloud"}))


def conversation():
    times = []
    for route, body, mime in [("transcribe?language=en", short, "audio/wav"),
                              ("chat", json.dumps(dict(language="en", level="B1", text=sentence)).encode(), "application/json"),
                              ("tts", json.dumps(dict(text=sentence, voice="af_bella")).encode(), "application/json")]:
        start = time.perf_counter()
        request(web+"/api/"+route, body, **{"Content-Type": mime})
        times.append(round(1000*(time.perf_counter()-start)))
    return times


if __name__ == "__main__":
    short = synth(sentence)
    pcm = decode(short)
    long = "Yesterday I visited the library with a friend and we spent the entire afternoon reading books about nature and talking about our next trip."
    extended = synth(long)
    examples = [("cold", short, sentence), ("warm", short, sentence), ("UK", synth(sentence, "bf_emma"), sentence),
                ("long", extended, long), ("word", synth("English"), "English"),
                ("missing", synth("What would you like today?"), sentence),
                ("extra", synth("What would you really like to talk about with me today?"), sentence),
                ("pause", wav(np.concatenate([pcm[:14000], np.zeros(48000), pcm[14000:]])), sentence),
                ("noise", wav(np.concatenate([pcm, pcm])+np.random.default_rng(1).normal(0,.1,2*len(pcm))), sentence),
                ("silent", wav(np.zeros(32000)), sentence), ("clip", wav(pcm*10), sentence)]
    request(lab+"/release", b"")
    conversation()
    print("idle MiB, CPU s", measure(), "GPU MiB", gpu(), "baseline STT/chat/TTS ms", conversation())
    with ThreadPoolExecutor(1) as pool:
        for name, data, text in examples:
            peak, cpu = measure()
            start = time.perf_counter()
            job = pool.submit(score, data, text)
            while not job.done():
                time.sleep(.05)
                peak = max(peak, measure()[0])
            r = job.result()
            elapsed = time.perf_counter()-start
            print(name, round(elapsed, 2), "s", peak, "MiB", round((measure()[1]-cpu)*100/elapsed,1),
                  "% core", r["reliable"], r["scores"], r["reasons"], flush=True)
        print("loaded", measure(), "GPU MiB", gpu(), "resident STT/chat/TTS ms", conversation())
        job = pool.submit(score, extended, long)
        print("concurrent STT/chat/TTS ms", conversation())
        job.result()
    start = time.perf_counter()
    request(lab+"/release", b"")
    print("release ms", round((time.perf_counter()-start)*1000), measure(), gpu())
