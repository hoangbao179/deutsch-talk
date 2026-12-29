"""Compare two samples per speaker from the first 12 SpeechOcean762 test speakers.
Place the official archive, test/wav.scp and resource/scores.json in .runtime.
"""
from collections import Counter
import json
from pathlib import Path
import tarfile
import numpy as np
from benchmark import score


def main():
    labels = json.loads(Path(".runtime/scores.json").read_bytes())
    test = dict(line.split() for line in Path(".runtime/wav.scp").read_text().splitlines())
    seen = Counter()
    wanted = {}
    for key, path in sorted(test.items()):
        speaker = path.split("/")[1]
        if speaker not in seen and len(seen) >= 12:
            break
        if seen[speaker] < 2:
            wanted[key] = path
            seen[speaker] += 1
    audio = {}
    with tarfile.open(".runtime/speechocean.tar.gz", "r|gz") as archive:
        for m in archive:
            key = Path(m.name).stem
            if key in wanted and m.name.endswith(wanted[key]) and m.isfile() and m.size < 6291456:
                audio[key] = archive.extractfile(m).read()
            if len(audio) == len(wanted):
                break
    assert len(audio) == 24
    pairs = []
    for key, data in audio.items():
        row = labels[key]
        r = score(data, row["text"])
        if r["reliable"]:
            pairs.append((row["total"]*10, r["scores"]["overall"]))
        print(key, row["total"], r["scores"].get("overall"), r["reasons"], flush=True)
    human, model = np.array(pairs).T
    print("accepted", len(pairs), "of", len(audio), "MAE", abs(human-model).mean(),
          "Pearson", np.corrcoef(human, model)[0, 1])


if __name__ == "__main__":
    main()
