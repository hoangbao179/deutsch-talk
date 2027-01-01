"""Loopback HTTP shim. No recording files or request logging."""
import json
import multiprocessing as mp
import os
import re
import select
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse
from engine import MODEL, VERSION, POLICY, worker
from evidence import tokens

gate = threading.Lock()
process = channel = loaded = None
last = 0
ttl = min(600, max(300, int(os.getenv("PRONUNCIATION_IDLE_TTL_SECONDS", "300"))))
port = urlparse(os.getenv("PRONUNCIATION_URL", "http://127.0.0.1:8003")).port


def unload():
    global process, channel, loaded
    if process:
        process.terminate()
        process.join(3)
        channel.close()
        process = channel = loaded = None


def run(connection, data, text, original):
    global process, channel, loaded, last
    if not process or not process.is_alive():
        unload()
        channel, child = mp.Pipe()
        loaded = mp.RawValue('b', False)
        process = mp.Process(target=worker, args=(child, loaded), daemon=True)
        process.start()
        child.close()
    deadline = time.monotonic() + 75
    channel.send((data, text, original))
    while not channel.poll(.1):
        if time.monotonic() > deadline or select.select([connection], [], [], 0)[0]:
            unload()
            return 504, {"error": "Đã dừng hoặc hết thời gian chấm."}
    last = time.monotonic()
    return channel.recv()


def ready():
    return all((MODEL / f).is_file() for f in ("config.json", "preprocessor_config.json",
                                               "vocab.json", "pytorch_model.bin"))


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass

    def reply(self, status, payload):
        raw = json.dumps(payload, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        try:
            self.end_headers()
            self.wfile.write(raw)
        except ConnectionError:
            pass

    def do_GET(self):
        if self.path not in ("/capabilities", "/health"):
            return self.reply(404, {})
        flag = loaded
        self.reply(200, dict(enabled=ready(), version=VERSION, policy=POLICY, loaded=bool(flag and flag.value),
                             languages=["en"], referenceRequired=True, maxSeconds=20))

    def do_POST(self):
        if self.headers.get("X-Lingua") != "1" or self.headers.get("Origin"):
            return self.reply(403, {})
        if not gate.acquire(False):
            return self.reply(429, {"error": "Đang chấm bản thu khác."})
        try:
            if self.path == "/release":
                unload()
                return self.reply(200, {"loaded": False})
            if self.path != "/assess" or not ready():
                return self.reply(503, {})
            mode = self.headers.get("X-Mode")
            text = unquote(self.headers.get("X-Reference", "")).strip()
            length = self.headers.get("Content-Length", "")
            if (mode not in ("read-aloud", "free-speech") or self.headers.get("X-Language") != "en"
                    or not re.fullmatch(r"[A-Za-z0-9 .,?!'’\-]{1,240}", text)
                    or not 1 <= len(tokens(text)) <= 40
                    or re.search(r"\d[.,:-]\d|[A-Za-z]\d|\d[A-Za-z]", text)):
                return self.reply(400, {"error": "Nhập câu tiếng Anh bằng chữ, tối đa 40 từ."})
            if not re.fullmatch("[0-9]{1,7}", length) or not 0 < int(length) <= 6291456:
                return self.reply(413, {})
            data = self.rfile.read(int(length))
            if len(data) != int(length):
                return
            original = unquote(self.headers.get("X-Original", "")).strip()
            if mode != "free-speech" or len(original) > 1000:
                original = ""
            status, result = run(self.connection, data, text, original or None)
            self.reply(status, dict(result, language="en", mode=mode, version=VERSION, policy=POLICY))
        except (EOFError, OSError, ValueError):
            unload()
            self.reply(503, {})
        finally:
            gate.release()


class Service(ThreadingHTTPServer):
    def service_actions(self):
        if process and time.monotonic()-last >= ttl and gate.acquire(False):
            try:
                if time.monotonic()-last >= ttl:
                    unload()
            finally:
                gate.release()


if __name__ == "__main__":
    if os.getenv("PRONUNCIATION_DEVICE", "cpu") != "cpu" or os.getenv("PRONUNCIATION_PROVIDER", "openpronounce") != "openpronounce":
        raise SystemExit("Only OpenPronounce CPU is supported")
    Service(("127.0.0.1", port), Handler).serve_forever()
