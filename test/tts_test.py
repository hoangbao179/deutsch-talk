"""Offline integration test for the optional Kokoro environment."""
import io
import json
import sys
import threading
import unittest
import wave
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import tts


class VoiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = tts.ThreadingHTTPServer(("127.0.0.1", 0), tts.Handler)
        cls.url = "http://127.0.0.1:" + str(cls.server.server_port)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def post(self, **values):
        body = {"text": "Good morning.", "voice": "af_bella", **values}
        req = Request(self.url + "/synthesize", json.dumps(body).encode(),
                      {"Content-Type": "application/json"})
        return urlopen(req, timeout=16)

    def test_voices(self):
        with urlopen(self.url + "/voices") as response:
            self.assertEqual(json.load(response)["voices"],
                             sorted(v for v in tts.model.get_voices() if v[:3] in ("af_", "am_", "bf_", "bm_")))
        with self.post() as response:
            self.assertEqual(response.getheader("Content-Type"), "audio/wav")
            with wave.open(io.BytesIO(response.read())) as audio:
                self.assertEqual(audio.getframerate(), 24000)
                self.assertGreater(audio.getnframes(), 0)

    def test_validation_and_busy(self):
        for bad in ({"speed": True}, {"speed": 1.51}, {"voice": "invalid"},
                    {"text": " "}, {"text": "a" * 601}):
            with self.assertRaises(HTTPError) as exc:
                self.post(**bad)
            self.assertEqual(exc.exception.code, 400)
        with tts.lock, self.assertRaises(HTTPError) as exc:
            self.post()
        self.assertEqual(exc.exception.code, 429)


if __name__ == "__main__":
    unittest.main()
