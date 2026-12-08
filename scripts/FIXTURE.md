# Local test fixture

`de-hallo.ogg` (downloaded into ignored `.runtime/`) is the unmodified German
pronunciation recording by Jeuwre, dated 2019-04-04, licensed CC BY-SA 4.0.
Source: https://commons.wikimedia.org/wiki/File:De-hallo.ogg
License: https://creativecommons.org/licenses/by-sa/4.0/

This is a 1.42-second native German sample, not a Vietnamese learner recording.
It verifies audio decoding and the live STT-to-LLM path, not learner accuracy.
The integration script expects this optional fixture; ordinary `npm test` does not.

`english-test.wav` is a local synthetic fixture generated with an installed English
Windows SAPI voice saying "Hello, my name is Bao. I am learning English."
It is stored only in ignored `.runtime/`, and is not a recording of the user's mic.
To regenerate, use Windows PowerShell's `System.Speech.Synthesis.SpeechSynthesizer`,
select an installed en-* voice, call `SetOutputToWaveFile` with that absolute path,
then `Speak` with the sentence above and `Dispose`.
