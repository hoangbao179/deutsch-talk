"""Decoder regression tests; imports the installed real Whisper model once."""
import io
import sys
import unittest
import wave
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from stt import decode_bounded

def wav(seconds):
    data = io.BytesIO()
    with wave.open(data, 'wb') as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(16000)
        output.writeframes(b'\0\0' * int(16000 * seconds))
    return data.getvalue()

class DecoderTests(unittest.TestCase):
    def test_short_audio(self):
        self.assertEqual(len(decode_bounded(wav(1))), 16000)
    def test_long_audio(self):
        self.assertEqual(len(decode_bounded(wav(120))), 16000 * 120)
        with self.assertRaises(ValueError):
            decode_bounded(wav(122))
    def test_invalid_audio(self):
        with self.assertRaises(Exception):
            decode_bounded(b'not audio')


    def test_actual_audio_stats(self):
        import numpy as np
        audio, stats = decode_bounded(wav(1), with_info=True)
        self.assertEqual(stats['decodedSampleRate'], 16000)
        self.assertEqual(stats['sourceChannels'], 1)
        self.assertEqual(stats['durationMs'], 1000)
        self.assertEqual(stats['rms'], 0)
        self.assertIsNone(stats['dbfs'])
        self.assertEqual(np.max(audio), 0)

    def test_idle_ttl_and_manual_release(self):
        import json
        import threading
        import time
        from urllib.error import HTTPError
        from urllib.request import Request, urlopen
        import stt

        class DummyModel:
            pass

        old_model, old_ttl, old_last = stt.model, stt.TTL, stt.last_used
        server = stt.BoundedServer(('127.0.0.1', 0), stt.Handler)
        url = f'http://127.0.0.1:{server.server_port}'
        threading.Thread(target=server.serve_forever, kwargs={'poll_interval': 0.05}, daemon=True).start()
        try:
            stt.model = DummyModel()
            stt.TTL = 300
            stt.last_used = time.monotonic()
            with urlopen(url + '/health') as r:
                health = json.load(r)
                self.assertTrue(health['ok'])
                self.assertTrue(health['loaded'])
            with self.assertRaises(HTTPError) as forbidden:
                urlopen(Request(url + '/release', data=b'', method='POST'))
            self.assertEqual(forbidden.exception.code, 403)
            with urlopen(Request(url + '/release', data=b'', headers={'X-Lingua': '1'}, method='POST')) as r:
                self.assertFalse(json.load(r)['loaded'])
            self.assertIsNone(stt.model)
            stt.model = DummyModel()
            stt.TTL = 1
            stt.last_used = time.monotonic() - 2
            server.service_actions()
            self.assertIsNone(stt.model)
            with urlopen(url + '/health') as r:
                health = json.load(r)
                self.assertTrue(health['ok'])
                self.assertFalse(health['loaded'])
        finally:
            server.shutdown()
            server.server_close()
            stt.model, stt.TTL, stt.last_used = old_model, old_ttl, old_last

if __name__ == '__main__':
    unittest.main()
