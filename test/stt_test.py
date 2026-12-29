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

if __name__ == '__main__':
    unittest.main()
