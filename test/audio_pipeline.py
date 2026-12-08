"""Live local API tests using public/synthetic fixtures; never records a microphone."""
import base64
import io
import json
import time
import sys
sys.stdout.reconfigure(encoding="utf-8")
import wave
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import av
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
config = {}
for line in (ROOT / '.env').read_text(encoding='utf-8-sig').splitlines():
    key, separator, value = line.partition('=')
    if separator:
        config[key.strip()] = value.strip().strip('"').strip("'")
BASE = 'http://127.0.0.1:' + config.get('PORT', '31789')
AUTH = 'Basic ' + base64.b64encode(('demo:' + config['DEMO_PASSWORD']).encode()).decode()

def post(path, raw, mime):
    start = time.perf_counter()
    request = Request(BASE + path, data=raw, headers={'Authorization': AUTH, 'X-Demo-Request': '1', 'Content-Type': mime})
    try:
        response = urlopen(request, timeout=75)
    except HTTPError as error:
        response = error
    with response:
        payload = json.loads(response.read())
        return {'status': response.status, 'wallMs': round((time.perf_counter()-start)*1000), 'data': payload}

def wav(samples, rate=16000):
    output = io.BytesIO()
    with wave.open(output, 'wb') as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(rate)
        file.writeframes((np.clip(samples, -1, 1)*32767).astype('<i2').tobytes())
    return output.getvalue()

def transcode(raw, container, codec):
    output = io.BytesIO()
    with av.open(io.BytesIO(raw)) as source, av.open(output, mode='w', format=container) as destination:
        stream = destination.add_stream(codec, rate=48000)
        stream.layout = 'mono'
        for frame in source.decode(audio=0):
            for packet in stream.encode(frame):
                destination.mux(packet)
        for packet in stream.encode(None):
            destination.mux(packet)
    return output.getvalue()

results = []
def run(name, raw, language='en', mime='audio/wav', query=''):
    result = post('/api/transcribe?language='+language+query, raw, mime)
    row = {'case': name, 'inputBytes': len(raw), **result}
    results.append(row)
    print(json.dumps(row, ensure_ascii=False), flush=True)
    (ROOT / '.runtime/audio-pipeline-results.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
    return result

def main():
    english = (ROOT / '.runtime/english-test.wav').read_bytes()
    german = (ROOT / '.runtime/de-hallo.ogg').read_bytes()
    for name, raw, language, mime in [('English WAV', english, 'en', 'audio/wav'), ('German Ogg', german, 'de', 'audio/ogg'), ('English WebM Opus', transcode(english,'webm','libopus'), 'en', 'audio/webm'), ('English MP4 AAC', transcode(english,'mp4','aac'), 'en', 'audio/mp4')]:
        result = run(name, raw, language, mime)
        assert result['status'] == 200, name
        assert result['data']['diagnostics']['language'] == language
        assert result['data']['diagnostics']['vad'] is False
        assert result['data']['diagnostics']['peak'] > 0
        if language == 'en':
            assert 'learning English' in result['data']['text'], name
        else:
            assert 'hallo' in result['data']['text'].lower()
        if name in ('English WAV', 'German Ogg'):
            body = json.dumps({'language':language, 'level':'A1', 'text':result['data']['text']}).encode()
            chat = post('/api/chat', body, 'application/json')
            results.append({'case':name+' to LLM', **chat})
            assert chat['status'] == 200
    silent = run('digital silence', wav(np.zeros(16000)))
    assert silent['status'] == 422 and silent['data']['code'] == 'SILENT_AUDIO'
    assert silent['data']['diagnostics']['rms'] == 0
    noise = run('background noise with explicit diagnostic VAD on', wav(np.random.default_rng(42).normal(0, .001, 32000)), query='&vad=on')
    assert noise['status'] == 422
    long = run('31 second decoded duration rejected', wav(np.zeros(16000*31)))
    assert long['status'] == 400
    with wave.open(io.BytesIO(english)) as file:
        rate = file.getframerate()
        source = np.frombuffer(file.readframes(file.getnframes()), dtype='<i2').astype(np.float32)/32768
    quiet = wav(source * .005, rate)
    filtered = run('known synthetic speech attenuated by 46dB, explicit diagnostic VAD on', quiet, query='&vad=on')
    unfiltered = run('same known speech, explicit debug VAD off', quiet, query='&vad=off')
    assert filtered['status'] in (200, 422)
    assert unfiltered['status'] in (200, 422)
    invalid = post('/api/transcribe?language=en&vad=off',english,'audio/wav')
    assert invalid['status'] == 200 and invalid['data']['diagnostics']['vad'] is False
    results.append({'case':'manual VAD off accepted without debug gate','status':invalid['status']})
    (ROOT / '.runtime/audio-pipeline-results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
    print('Audio pipeline integration assertions PASS', flush=True)

if __name__ == '__main__':
    main()
