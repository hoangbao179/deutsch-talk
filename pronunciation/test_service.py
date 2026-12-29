import io
import unittest
import wave
from unittest.mock import patch
import numpy as np
import engine


def fixture(seconds):
    f = io.BytesIO()
    with wave.open(f, "wb") as w:
        w.setparams((2, 2, 8000, 0, "NONE", ""))
        w.writeframes(bytes(seconds*8000*4))
    return f.getvalue()


class ServiceTest(unittest.TestCase):
    def test_decode(self):
        samples = engine.decode(fixture(2))
        self.assertEqual(samples.shape, (32000,))
        for invalid in (b"not audio", b"RIFFgarbage", fixture(21)):
            with self.assertRaises(ValueError):
                engine.decode(invalid)

    def test_quality_before_inference(self):
        with patch("openpronounce.assess") as op:
            for x in (np.zeros(32000), np.ones(800), np.ones(32000)):
                result = engine.assess(x, "Good morning")
                self.assertFalse(result["reliable"])
                self.assertFalse(result["scores"])
            op.assert_not_called()

    def test_no_invented_scores(self):
        data = dict(scores={"accuracy": 73}, reliable=True, reasons=[], differences={"words":[
            dict(word="hello", mispronounced=False, start=.1, end=.5, expected=[], actual=[])]})
        with patch("openpronounce.assess", return_value=data):
            result = engine.assess(np.sin(np.arange(20000))*.4, "Hello there")
            self.assertEqual(result["scores"], {"accuracy": 73})
            self.assertNotIn("score", result["words"][0])
            data.update(reliable=False, reasons=["mismatch"])
            self.assertFalse(engine.assess(np.sin(np.arange(20000))*.4, "Hello there")["scores"])
