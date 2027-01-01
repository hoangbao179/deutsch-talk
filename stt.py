"""Local-only multilingual STT. The model is downloaded on first startup."""
import gc
import io
from pathlib import Path
import json
import os
import time
import threading
import math
from urllib.parse import urlsplit, parse_qs
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import av
import numpy as np


def _env_int(name, fallback):
    raw = os.environ.get(name, "").strip()
    return int(raw) if raw else fallback


MODEL = os.environ.get("WHISPER_MODEL", "small")
if MODEL not in ("small", "base", "medium", "turbo"):
    raise ValueError("Unsupported WHISPER_MODEL")
THREADS = max(1, min(8, _env_int("STT_CPU_THREADS", 2)))
TTL = max(0, _env_int("STT_IDLE_TTL_SECONDS", _env_int("AI_IDLE_TTL_SECONDS", 180)))
DEVICE, PRECISION = ("cuda", "int8_float16") if MODEL == "turbo" else ("cpu", "int8")
if MODEL == "turbo" and os.name == "nt":
    vendor = Path.home() / ".lmstudio/extensions/backends/vendor/win-llama-cuda12-vendor-v2"
    if (vendor / "cublas64_12.dll").is_file():
        os.environ["PATH"] = str(vendor) + os.pathsep + os.environ["PATH"]
model = None
last_used = 0.0
lock = threading.Lock()


def ensure_model():
    global model, MODEL, DEVICE, PRECISION, last_used
    if model is not None:
        last_used = time.monotonic()
        return model
    from faster_whisper import WhisperModel
    if MODEL == "turbo" and DEVICE == "cuda":
        try:
            candidate = WhisperModel(MODEL, device="cuda", compute_type="int8_float16", num_workers=1)
            # Force lazy CUDA initialization before advertising readiness.
            list(candidate.transcribe(np.zeros(16000, dtype=np.float32), language="en", beam_size=1)[0])
            model = candidate
            last_used = time.monotonic()
            print(f"Loaded Whisper {MODEL} ({DEVICE}/{PRECISION})", flush=True)
            return model
        except (RuntimeError, ValueError, OSError):
            print("Turbo unavailable, using Small CPU", flush=True)
            MODEL, DEVICE, PRECISION = "small", "cpu", "int8"
    model = WhisperModel(MODEL, device=DEVICE, compute_type=PRECISION, cpu_threads=THREADS, num_workers=1)
    last_used = time.monotonic()
    print(f"Loaded Whisper {MODEL} ({DEVICE}/{PRECISION}, threads={THREADS})", flush=True)
    return model


def unload_model():
    global model
    if model is not None:
        model = None
        gc.collect()
        print("Unloaded idle Whisper model", flush=True)


class BoundedServer(ThreadingHTTPServer):
    slots = threading.BoundedSemaphore(4)

    def service_actions(self):
        if TTL > 0 and model is not None and time.monotonic() - last_used >= TTL:
            if lock.acquire(blocking=False):
                try:
                    if model is not None and time.monotonic() - last_used >= TTL:
                        unload_model()
                finally:
                    lock.release()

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

def decode_bounded(raw, with_info=False):
    """Stop decoding at the limit, before allocating an arbitrarily long waveform."""
    chunks, total = [], 0
    with av.open(io.BytesIO(raw)) as container:
        stream = container.streams.audio[0]
        source = {"container": container.format.name, "codec": stream.codec_context.name}
        resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
        for frame in container.decode(audio=0):
            source["sourceSampleRate"] = frame.sample_rate
            source["sourceChannels"] = len(frame.layout.channels)
            for output in resampler.resample(frame):
                total += output.samples
                if total > 16000 * 121:
                    raise ValueError("Audio too long")
                chunks.append(output.to_ndarray().reshape(-1))
        for output in resampler.resample(None):
            total += output.samples
            if total > 16000 * 121:
                raise ValueError("Audio too long")
            chunks.append(output.to_ndarray().reshape(-1))
    if not total:
        raise ValueError("Empty audio")
    audio = np.concatenate(chunks).astype(np.float32) / 32768.0
    if with_info:
        rms = float(np.sqrt(np.mean(audio.astype(np.float64) ** 2)))
        source.update({"decodedSampleRate": 16000, "decodedChannels": 1,
                       "decodedSamples": len(audio), "durationMs": round(len(audio) / 16),
                       "rms": round(rms, 8), "peak": round(float(np.max(np.abs(audio))), 8),
                       "dbfs": round(20 * math.log10(rms), 2) if rms else None})
        return audio, source
    return audio

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/health":
            return self.send_json(200, {"ok": True, "model": MODEL, "device": DEVICE,
                                        "compute_type": PRECISION, "loaded": model is not None})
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
        if url.path == "/release":
            if self.headers.get("X-Lingua") != "1" or self.headers.get("Origin"):
                return self.send_json(403, {"error": "Forbidden"})
            if not lock.acquire(blocking=False):
                return self.send_json(429, {"error": "Busy"})
            try:
                unload_model()
                return self.send_json(200, {"loaded": False})
            finally:
                lock.release()
        if url.path != "/transcribe":
            return self.send_json(404, {"error": "Not found"})
        params = parse_qs(url.query, keep_blank_values=True)
        language = params.get("language", ["de"])[0]
        if language not in ("de", "en"):
            return self.send_json(400, {"error": "Invalid language"})
        vad = params.get("vad", ["off"])[0]
        if vad not in ("on", "off"):
            return self.send_json(400, {"error": "Invalid VAD value"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self.send_json(400, {"error": "Invalid length"})
        if not 0 < size <= 6 * 1024 * 1024:
            return self.send_json(413, {"error": "Invalid size"})
        if not lock.acquire(blocking=False):
            return self.send_json(429, {"error": "Busy"})
        try:
            start = time.perf_counter()
            raw = self.rfile.read(size)
            if len(raw) != size:
                return self.send_json(400, {"error": "Incomplete audio upload"})
            # Decode in memory; never save student audio to disk.
            try:
                audio, diagnostics = decode_bounded(raw, with_info=True)
            except Exception:
                return self.send_json(400, {"error": "Invalid audio or duration over 120 seconds plus codec padding"})
            diagnostics.update({"language": language, "vad": vad == "on", "uploadBytes": size})
            if not np.any(audio):
                return self.send_json(200, {"text": "", "code": "SILENT_AUDIO", "diagnostics": diagnostics,
                                            "ms": round((time.perf_counter()-start)*1000)})
            inference_start = time.perf_counter()
            active_model = ensure_model()
            segments, info = active_model.transcribe(audio, language=language, task="transcribe", beam_size=1,
                                                     vad_filter=vad == "on", condition_on_previous_text=False)
            text = " ".join(s.text.strip() for s in segments).strip()
            global last_used
            last_used = time.monotonic()
            diagnostics["inferenceMs"] = round((time.perf_counter()-inference_start)*1000)
            diagnostics["durationAfterVadMs"] = round(info.duration_after_vad * 1000)
            code = "OK" if text else "NO_SPEECH_AFTER_VAD" if info.duration_after_vad == 0 else "EMPTY_TRANSCRIPT"
            self.send_json(200, {"text": text, "code": code, "diagnostics": diagnostics,
                                 "ms": round((time.perf_counter()-start)*1000)})
        except Exception:
            self.send_json(503, {"error": "STT inference failed"})
        finally:
            lock.release()

    def log_message(self, fmt, *args):
        pass

if __name__ == "__main__":
    ensure_model()
    port = int(os.environ.get("STT_PORT", 8001))
    print(f"Whisper ready: http://127.0.0.1:{port}", flush=True)
    BoundedServer(("127.0.0.1", port), Handler).serve_forever()
