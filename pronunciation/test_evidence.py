import unittest
from unittest.mock import patch

import numpy as np

import engine
import evidence


class EvidenceTest(unittest.TestCase):
    def test_text(self):
        self.assertEqual(evidence.align("I’m 25!", "I am twenty-five"), [])
        self.assertEqual(evidence.align("bear right two too their", "bare write too to there"), [])
        self.assertEqual(evidence.tokens("Hello.I.am.a.developer."), ["hello", "i", "am", "a", "developer"])
        self.assertEqual(evidence.reference("007"), "zero zero seven")
        for a, b, kind in [("the ship", "the sheep", "substitution"), ("we go", "we", "missing"),
                           ("we go", "we go now", "extra")]:
            self.assertEqual(evidence.align(a, b)[0]["kind"], kind)

    def test_no_gain_or_internal_cut(self):
        tone = .004*np.sin(np.arange(8000)*.2)
        wave = np.r_[tone, np.zeros(32000), tone]
        for seconds in (0, 2, 6, 12):
            samples, q = evidence.prepare(np.pad(wave, seconds*16000))
            offset = int(q["offsetMs"]*16)
            self.assertEqual(offset, max(0, seconds*16000-evidence.PAD_MS*16))
            start = seconds*16000-offset
            np.testing.assert_array_equal(samples[start:start+len(wave)], wave)
            self.assertFalse(q["issues"])
        with self.assertRaises(ValueError):
            evidence.prepare(np.array([np.nan]))

    def test_audio_gate(self):
        for x, reason in [(np.ones(16000), "clipped"), (np.zeros(16000), "silent"),
                          (np.full(16000, .0002), "too_quiet"),
                          (np.random.default_rng(3).normal(0, .1, 32000), "noisy")]:
            with patch("evidence.whisper") as stt:
                result = engine.assess(x, "test one", cross_check=True)
                self.assertFalse(result["scores"])
                self.assertIn(reason, result["reasons"])
                stt.assert_not_called()

    def test_evidence_not_a_score(self):
        word = dict(word="pear", position=1, start=.2, end=.5, confidence=.12,
                    mispronounced=False, expected=list(evidence.pronunciation("pear")), actual=[])
        raw = dict(reliable=True, reasons=[], scores={"total": 83.7},
                   differences=dict(words=[word], alignment={"reliable": True}))
        def decide():
            return evidence.decide(raw, "a pear", {"offsetMs": 500}, "a bear", "whisper", False)
        result = decide()
        self.assertEqual(result["assessmentStatus"], "needs_review")
        self.assertEqual(result["scores"], {"overall": 83.7})
        self.assertEqual(result["words"][0]["startMs"], 700)
        word["actual"] = list(evidence.pronunciation("bear"))
        self.assertEqual(decide()["assessmentStatus"], "content_mismatch")
        self.assertFalse(decide()["scores"])
        raw["reliable"] = False
        word["actual"] = []
        self.assertFalse(decide()["reliable"])

    def test_reuse_and_offline(self):
        word = dict(word="one", position=0, start=0, end=.4, expected=[], actual=[], mispronounced=False)
        raw = dict(reliable=True, reasons=[], scores={"total": 91}, differences=dict(words=[word]))
        wave = np.sin(np.arange(16000))*.1
        with patch("openpronounce.assess", return_value=raw), patch("evidence.whisper", return_value=None) as stt:
            result = engine.assess(wave, "one two", "one two", True)
            self.assertEqual(result["contentMatch"]["source"], "conversation")
            self.assertEqual(engine.assess(wave, "one", cross_check=True)["scores"], {})
            stt.assert_not_called()
            result = engine.assess(wave, "one two", cross_check=True)
            self.assertEqual(result["contentMatch"]["source"], "unavailable")
            self.assertEqual(result["scores"]["overall"], 91)
            stt.assert_called_once()
