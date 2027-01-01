"""Offline Fast adapter. The model runs only inside the disposable worker."""
import io
import os
from pathlib import Path

MODEL = Path(__file__).resolve().parents[1] / ".runtime" / "phones"
POLICY = "2.3.1"
VERSION = "openpronounce-1.1.0-fast-ae45363b"


def decode(data):
    import av
    import numpy as np
    # Refuse playlists, external protocols and non-audio containers.
    if data[:4] not in (b"RIFF", b"OggS", bytes.fromhex("1a45dfa3")) and data[4:8] != b"ftyp":
        raise ValueError()
    with av.open(io.BytesIO(data), options={"protocol_whitelist": "pipe"}) as src:
        if not src.streams.audio or src.streams.video:
            raise ValueError()
        src.streams.audio[0].thread_count = 1
        convert = av.AudioResampler(format="flt", layout="mono", rate=16000)
        chunks, n = [], 0
        for frame in src.decode(audio=0):
            for block in convert.resample(frame):
                n += block.samples
                if n > 320000:
                    raise ValueError()
                chunks.append(block.to_ndarray().flatten())
        chunks.extend(b.to_ndarray().flatten() for b in convert.resample(None))
        pcm = np.concatenate(chunks)
        if not 0 < pcm.size <= 320000 or not np.isfinite(pcm).all():
            raise ValueError()
        return pcm


def assess(pcm, text, original=None, cross_check=False):
    import openpronounce as op
    import evidence
    samples, quality = evidence.prepare(pcm)
    empty = dict(source="unavailable", transcript=None, changes=[])
    if quality["issues"]:
        return dict(reliable=False, reasons=quality["issues"], scores={}, words=[],
                    assessmentStatus="insufficient_audio", audioQuality=quality, contentMatch=empty)
    normalized = evidence.reference(text)
    single = len(evidence.tokens(text)) == 1
    if len(evidence.tokens(normalized)) > 40 or len(normalized) > 240:
        return dict(reliable=False, reasons=["length"], scores={}, words=[],
                    assessmentStatus="unsupported", audioQuality=quality, contentMatch=empty)
    raw = op.assess(samples, normalized, acoustic=False, transcription=False, prosody=False)
    transcript = original
    if not transcript and cross_check and not single:
        transcript = evidence.whisper(samples)
    source = "conversation" if original else "whisper" if transcript else "unavailable"
    return evidence.decide(raw, normalized, quality, transcript, source, single)


def worker(pipe, loaded):
    threads = str(max(1, min(2, int(os.getenv("PRONUNCIATION_THREADS", "2")))))
    os.environ.update(HF_HUB_OFFLINE="1", OPENPRONOUNCE_DEVICE="cpu",
                      OPENPRONOUNCE_PHONEME_MODEL=str(MODEL), OMP_NUM_THREADS=threads,
                      MKL_NUM_THREADS=threads, OPENBLAS_NUM_THREADS="1")
    while True:
        data, text, original = pipe.recv()
        try:
            pcm = decode(data)
        except Exception:
            del data, text, original
            pipe.send((400, {"error": "Không đọc được âm thanh hoặc quá 20 giây."}))
            continue
        try:
            import torch
            torch.set_num_threads(int(threads))
            with torch.inference_mode():
                result = assess(pcm, text, original, cross_check=True)
                from openpronounce import phones
                loaded.value = bool(phones._load_model.cache_info().currsize)
                pipe.send((200, result))
                del result
        except Exception as exc:
            print(type(exc).__name__, flush=True)
            pipe.send((503, {"error": "Không thể chấm lúc này."}))
        finally:
            del pcm, data, text, original
