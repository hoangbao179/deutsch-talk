"""Local-only German STT. The model is downloaded on first startup."""
import io
import json
import os
import time
import threading
from urllib.parse import urlsplit, parse_qs
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from faster_whisper import WhisperModel
import av
import numpy as np

MODEL = os.environ.get("WHISPER_MODEL", "small")
print(f"Loading Whisper {MODEL} (CPU/int8)...", flush=True)
if MODEL not in ("small", "base"):
    raise ValueError("WHISPER_MODEL must be small or base")
model = WhisperModel(MODEL, device="cpu", compute_type="int8", cpu_threads=4, num_workers=1)
lock = threading.Lock()

class BoundedServer(ThreadingHTTPServer):
    slots = threading.BoundedSemaphore(4)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()

def decode_bounded(raw):
    """Stop decoding at the limit, before allocating an arbitrarily long waveform."""
    chunks, total = [], 0
    with av.open(io.BytesIO(raw)) as container:
        resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
        for frame in container.decode(audio=0):
            for output in resampler.resample(frame):
                total += output.samples
                if total > 16000 * 30:
                    raise ValueError("Audio too long")
                chunks.append(output.to_ndarray().reshape(-1))
        for output in resampler.resample(None):
            total += output.samples
            if total > 16000 * 30:
                raise ValueError("Audio too long")
            chunks.append(output.to_ndarray().reshape(-1))
    if not total:
        raise ValueError("Empty audio")
    return np.concatenate(chunks).astype(np.float32) / 32768.0

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/health":
            return self.send_json(200, {"ok": True, "model": MODEL, "device": "cpu", "compute_type": "int8"})
        self.send_json(404, {"error": "Not found"})

    def setup(self):
        super().setup()
        self.connection.settimeout(20)

    def send_json(self, status, data):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        try:
            self.wfile.write(payload)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_POST(self):
        url = urlsplit(self.path)
        if url.path != "/transcribe":
            return self.send_json(404, {"error": "Not found"})
        language = parse_qs(url.query, keep_blank_values=True).get("language", ["de"])[0]
        if language not in ("de", "en"):
            return self.send_json(400, {"error": "Invalid language"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self.send_json(400, {"error": "Invalid length"})
        if not 0 < size <= 3 * 1024 * 1024:
            return self.send_json(413, {"error": "Invalid size"})
        if not lock.acquire(blocking=False):
            return self.send_json(429, {"error": "Busy"})
        try:
            start = time.perf_counter()
            raw = self.rfile.read(size)
            # Decode in memory; never save student audio to disk.
            audio = decode_bounded(raw)
            if not 0 < len(audio) <= 16000 * 30:
                return self.send_json(400, {"error": "Audio must be under 30 seconds"})
            segments, _ = model.transcribe(audio, language=language, beam_size=1, vad_filter=True, condition_on_previous_text=False)
            text = " ".join(s.text.strip() for s in segments).strip()
            self.send_json(200, {"text": text, "ms": round((time.perf_counter()-start)*1000)})
        except Exception:
            self.send_json(400, {"error": "Could not transcribe audio"})
        finally:
            lock.release()

    def log_message(self, fmt, *args):
        pass

if __name__ == "__main__":
    print("Whisper ready: http://127.0.0.1:8001", flush=True)
    BoundedServer(("127.0.0.1", 8001), Handler).serve_forever()
