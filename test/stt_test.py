"""Exercise the HTTP handler without importing or downloading a real model."""
import http.client
import runpy
import threading
import unittest
from unittest.mock import MagicMock, patch
from http.server import ThreadingHTTPServer


class LanguageTest(unittest.TestCase):
    def test_language(self):
        whisper = MagicMock()
        audio = MagicMock()
        audio.decode_audio.return_value = [0]
        with patch.dict("sys.modules", {"faster_whisper": whisper, "faster_whisper.audio": audio}):
            handler = runpy.run_path("stt.py")["Handler"]
        transcribe = whisper.WhisperModel.return_value.transcribe
        transcribe.return_value = ([], None)
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                for lang in (None, "de", "en", "fr", ""):
                    headers = {} if lang is None else {"X-Language": lang}
                    conn = http.client.HTTPConnection(*server.server_address, timeout=3)
                    conn.request("POST", "/transcribe", b"audio", headers)
                    response = conn.getresponse()
                    response.read()
                    self.assertEqual(response.status, 200 if lang in (None, "de", "en") else 400)
                    conn.close()
                self.assertEqual([c.kwargs["language"] for c in transcribe.call_args_list], ["de", "de", "en"])
            finally:
                server.shutdown()


if __name__ == "__main__":
    unittest.main()
