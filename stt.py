"""Local-only multilingual STT. The model is downloaded on first startup."""
import io
import json
import os
import time
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio

MODEL = os.environ.get("WHISPER_MODEL", "small")
print(f"Loading Whisper {MODEL} (CPU/int8)...", flush=True)
model = WhisperModel(MODEL, device="cpu", compute_type="int8", cpu_threads=4, num_workers=1)
lock = threading.Lock()

class Handler(BaseHTTPRequestHandler):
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
        if self.path != "/transcribe":
            return self.send_json(404, {"error": "Not found"})
        try:
            language = self.headers.get("X-Language", "de")
            if language not in ("de", "en") or len(self.headers.get_all("X-Language", [])) > 1:
                return self.send_json(400, {"error": "Invalid language"})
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
            audio = decode_audio(io.BytesIO(raw), sampling_rate=16000)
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
    ThreadingHTTPServer(("127.0.0.1", 8001), Handler).serve_forever()
