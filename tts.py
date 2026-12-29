"""Local Kokoro CPU server. No transcript logging or audio files."""
import io
import re
import json
import os
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

os.environ.update(OMP_NUM_THREADS="2", OPENBLAS_NUM_THREADS="1", MKL_NUM_THREADS="1")
import numpy as np
import onnxruntime as ort
from kokoro_onnx import Kokoro

root = Path(__file__).parent / ".runtime"
options = ort.SessionOptions()
options.intra_op_num_threads = 2
options.inter_op_num_threads = 1
options.add_session_config_entry("session.intra_op.allow_spinning", "0")
session = ort.InferenceSession(str(root / "kokoro-v1.0.onnx"), options, providers=["CPUExecutionProvider"])
model = Kokoro.from_session(session, str(root / "voices-v1.0.bin"))
voices = sorted(v for v in model.get_voices() if re.fullmatch(r"[ab][fm]_[a-z]+", v))
lock = threading.Lock()


def synthesize(text, voice, speed):
    samples, rate = model.create(text, voice=voice, speed=speed,
                                 lang="en-gb" if voice.startswith("b") else "en-us")
    if not len(samples) or not np.isfinite(samples).all() or not samples.any():
        raise ValueError("Invalid audio")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setparams((1, 2, rate, 0, "NONE", ""))
        out.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
    return buf.getvalue()


class Handler(BaseHTTPRequestHandler):
    timeout = 15

    def log_message(self, *args):
        pass

    def respond(self, status, data=None):
        audio = isinstance(data, bytes)
        body = data if audio else json.dumps(data or {}).encode()
        self.send_response(status)
        self.send_header("Content-Type", "audio/wav" if audio else "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        try:
            self.end_headers()
            self.wfile.write(body)
        except ConnectionError:
            pass  # Preview cancelled while synthesizing.

    def do_GET(self):
        if self.path not in ("/health", "/voices"):
            return self.respond(404)
        self.respond(200, {"ok": bool(voices), "voices": voices, "engine": "kokoro"})

    def do_POST(self):
        if self.path != "/synthesize":
            return self.respond(404)
        if self.headers.get_content_type() != "application/json":
            return self.respond(415)
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= 8192:
                return self.respond(413)
            data = json.loads(self.rfile.read(n))
            text, voice, speed = data["text"], data["voice"], data.get("speed", 1)
            if (not isinstance(text, str) or not text.strip() or len(text) > 600
                    or voice not in voices or type(speed) not in (float, int)
                    or not 0.5 <= speed <= 1.5):
                return self.respond(400)
        except (TypeError, ValueError, KeyError):
            return self.respond(400)
        if not lock.acquire(False):
            return self.respond(429)
        # Retain the single synthesis slot until native inference really exits.
        done, result = threading.Event(), []
        def generate():
            try:
                result.append(synthesize(text, voice, speed))
            except Exception:
                pass
            finally:
                lock.release()
                done.set()
        threading.Thread(target=generate, daemon=True).start()
        if not done.wait(12):
            return self.respond(504)
        self.respond(200, result[0]) if result else self.respond(503)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 8002), Handler).serve_forever()
