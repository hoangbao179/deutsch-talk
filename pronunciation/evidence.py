"""Local content evidence. Never derive a pronunciation score from text."""
import http.client
import io
import json
import re
import wave

# Same 35 dB relative activity range as OpenPronounce audio.split_speech.
# Keep a generous margin on both sides. Never gate within a sentence.
ACTIVITY_DB = 35
PAD_MS = 320
TOKEN = re.compile(r"\b[\w']+\b")


def tokens(text):
    return TOKEN.findall(text.lower().replace("’", "'"))


def reference(text):
    from openpronounce.g2p import number_words
    def digits(match):
        n = match[0]
        if len(n) > 9 or n.startswith("0"):
            return " ".join(number_words(int(c))[0] for c in n)
        return " ".join(number_words(int(n)))
    return re.sub(r"\b[0-9]+\b", digits, text.replace("’", "'"))


def prepare(pcm):
    import numpy as np
    from openpronounce.audio import quality
    if not pcm.size or not np.isfinite(pcm).all():
        raise ValueError("invalid pcm")
    # 25 ms RMS windows as in audio.quality, including the last partial window.
    n = len(pcm)
    frames = np.pad(pcm, (0, -n % 400)).reshape(-1, 400)
    rms = np.sqrt(np.mean(frames**2, axis=1))
    active = np.flatnonzero(rms > rms.max() * 10**(-ACTIVITY_DB/20))
    first = int(active[0])*400 if active.size else 0
    end = min(n, (int(active[-1])+1)*400) if active.size else 0
    start = max(0, first-PAD_MS*16)
    stop = min(n, end+PAD_MS*16) if active.size else n
    samples = pcm[start:stop]
    report = quality(samples, 16000)
    return samples, dict(originalMs=n/16, trimmedMs=len(samples)/16, offsetMs=start/16,
                         leadingSilenceMs=first/16, trailingSilenceMs=(n-end)/16,
                         speechMs=(end-first)/16, **report)


def whisper(samples):
    import numpy as np
    data = io.BytesIO()
    with wave.open(data, "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", ""))
        out.writeframes((np.clip(samples, -1, 1)*32767).astype("<i2").tobytes())
    conn = http.client.HTTPConnection("127.0.0.1", 8001, timeout=12)
    try:
        conn.request("POST", "/transcribe?language=en&vad=off", data.getvalue(),
                     {"Content-Type": "audio/wav"})
        response = conn.getresponse()
        if response.status == 200:
            value = json.loads(response.read(65536)).get("text")
            if isinstance(value, str) and 0 < len(value.strip()) <= 1000:
                return value.strip()
    except (OSError, http.client.HTTPException, ValueError, AttributeError):
        pass
    finally:
        conn.close()
    return None


def expanded(text):
    forms = {"can't": "can not", "cannot": "can not", "won't": "will not",
             "i'm": "i am", "let's": "let us"}
    for index, word in enumerate(tokens(reference(text))):
        value = forms.get(word, word)
        for suffix, full in [("n't", "not"), ("'re", "are"), ("'ll", "will"), ("'ve", "have")]:
            if value.endswith(suffix):
                value = value[:-len(suffix)]+" "+full
        for token in value.split():
            yield token, index


def pronunciation(word):
    from openpronounce import g2p
    if not word or g2p.is_guessed(word, "en"):
        return ()
    return g2p.phones_by_word(word)[1][0]


def align(text, transcript):
    """Minimum edit path with dictionary homophones at zero cost."""
    a, b = list(expanded(text)), list(expanded(transcript))
    phones = {w: pronunciation(w) for w, _ in a+b}
    cost = [list(range(len(b)+1))]
    for i, (x, _) in enumerate(a, 1):
        row = [i]
        for j, (y, _) in enumerate(b, 1):
            same = x == y or bool(phones[x] and phones[x] == phones[y])
            row.append(min(cost[-1][j]+1, row[-1]+1, cost[-1][j-1]+int(not same)))
        cost.append(row)
    changes = []
    i, j = len(a), len(b)
    while i or j:
        x, pos = a[i-1] if i else ("", -1)
        y = b[j-1][0] if j else ""
        if i and j and (x == y or (phones[x] and phones[x] == phones[y])):
            i, j = i-1, j-1
            continue
        if i and j and cost[i][j] == cost[i-1][j-1]+1:
            kind = "substitution"
            i, j = i-1, j-1
        elif i and cost[i][j] == cost[i-1][j]+1:
            kind, y, i = "missing", "", i-1
        else:
            kind, x, j = "extra", "", j-1
            pos += 1
        changes.append(dict(kind=kind, position=pos, expected=x, heard=y,
                            expectedPhones=list(phones.get(x, ())), heardPhones=list(phones.get(y, ()))))
    return changes[::-1]


def report_word(w, offset):
    def timing(item):
        return dict(startMs=round(item["start"]*1000+offset), endMs=round(item["end"]*1000+offset))
    result = dict(word=w["word"], attention=w["mispronounced"], expected=w["expected"],
                  detected=w["actual"], missing=bool(w.get("missing")), **timing(w))
    for key, field in [("position", "position"), ("confidence", "mispronunciationProbability"),
                       ("missing_confidence", "missingProbability")]:
        if key in w:
            result[field] = w[key]
    result["phones"] = [dict(expected=p["expected"], heard=p["heard"],
                             errorProbability=p["confidence"], **timing(p)) for p in w.get("phones", [])]
    return result


def decide(raw, text, quality, transcript, source, single):
    diff = raw["differences"]
    alignment = diff.get("alignment", {})
    offset = quality["offsetMs"]
    words = [report_word(w, offset) for w in diff.get("words", []) if not w.get("guessed")]
    missing = [w["word"] for w in words if w["missing"]]
    extra = [dict(after=x["after"], before=x["before"], heard=x["heard"],
                  startMs=round(x["start"]*1000+offset), endMs=round(x["end"]*1000+offset))
             for x in diff.get("extra", [])]
    if transcript and not tokens(transcript):
        transcript, source = None, "unavailable"
    changes = align(text, transcript) if transcript else []
    reasons = list(raw["reasons"])
    if missing and not any(r.startswith("not said") for r in reasons):
        reasons.append("not said: " + ", ".join(missing))
    if single:
        reasons.append("single")
    if not words or not raw["scores"]:
        reasons.append("insufficient")
    mismatch = alignment.get("reliable") is False or "speech that is not in the sentence" in reasons
    # Only corroborate a substitution when the detected phones support the alternative.
    for c in changes:
        word = next((w for w in words if w.get("position") == c["position"]), None)
        c["corroborated"] = bool(
            (c["kind"] == "missing" and word and word["missing"]) or
            (c["kind"] == "extra" and any(
                x["before"] == c["position"] or
                (x["before"] is None and x["after"] == c["position"]-1)
                for x in extra)) or
            (c["kind"] == "substitution" and word and c["heardPhones"]
             and word["detected"] == c["heardPhones"] and word["expected"] != word["detected"]))
    confirmed = any(c["corroborated"] for c in changes)
    if confirmed:
        reasons.append("content")
    valid = bool(raw["reliable"] and not reasons)
    if single:
        status = "unsupported"
    elif confirmed or (mismatch and changes):
        status = "content_mismatch"
    elif missing or (valid and (changes or extra)):
        status = "needs_review"
    elif not valid:
        status = "low_confidence"
    else:
        status = "assessed"
    scores = raw["scores"] or {}
    mapped = {k: scores[v] for k, v in (("overall", "total"), ("accuracy", "accuracy"),
              ("fluency", "fluency"), ("prosody", "prosodic")) if valid and v in scores}
    return dict(reliable=valid, reasons=reasons, scores=mapped, assessmentStatus=status,
                audioQuality=quality, alignment=alignment, engineReliable=raw["reliable"],
                contentMatch=dict(source=source, transcript=transcript, changes=changes),
                missingWords=missing, extraSpeech=extra, wordEvidence=words,
                engineReasons=raw["reasons"],
                words=[] if mismatch or not raw["reliable"] else [w for w in words if not w["missing"]])
