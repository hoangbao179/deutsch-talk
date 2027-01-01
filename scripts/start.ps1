param([switch]$OpenBrowser)
. "$PSScriptRoot/common.ps1"
$config = Read-Config
foreach ($key in 'AI_PROFILE','LLM_PROVIDER','LMSTUDIO_MODEL','OLLAMA_MODEL','AI_MAX_CONTEXT','AI_IDLE_TTL_SECONDS','STT_IDLE_TTL_SECONDS','STT_CPU_THREADS') {
    if ($config[$key]) { Set-Item "Env:$key" $config[$key] }
}
$env:HF_HUB_OFFLINE = '1'
$port = if ($config.PORT) { [int]$config.PORT } else { 31789 }
$headers = Auth-Headers $config
if ($config.PRONUNCIATION_ENABLED -eq 'true') {
    try { & "$PSScriptRoot/pronunciation-start.ps1" } catch { Write-Warning $_ }
}
$existing = Probe "http://127.0.0.1:$port/api/health" $headers
if ($existing -and $existing.ok) {
    if ($existing.provider -ne $config.LLM_PROVIDER) { throw 'Run npm run stop before switching profiles.' }
    Write-Host "Đã sẵn sàng: http://localhost:$port"
    if ($OpenBrowser) { Start-Process "http://localhost:$port" }
    return
}
Assert-Free $port
if ($config.LLM_PROVIDER -eq 'lmstudio') {
    $running = Probe "$($config.OLLAMA_URL)/api/ps"
    if ($running.models.Count) { throw 'Ollama model active. Leave it untouched and wait for idle.' }
    $env:LINGUA_LMS = Find-Tool lms "$HOME/.lmstudio/bin/lms.exe"
    $env:LINGUA_MANAGED = '1'
    if (!(Probe "$($config.LMSTUDIO_URL)/v1/models")) {
        $lmPort = ([uri]$config.LMSTUDIO_URL).Port
        Assert-Free $lmPort
        & $env:LINGUA_LMS server start --bind 127.0.0.1 --port $lmPort
        if ($LASTEXITCODE) { throw 'LM Studio API failed.' }
        $null = Wait-Ready "$($config.LMSTUDIO_URL)/v1/models"
    }
} else {
    $inventory = Probe "$($config.LMSTUDIO_URL)/api/v1/models"
    if ($inventory.models | Where-Object { $_.type -eq 'llm' -and $_.loaded_instances.Count }) {
        throw 'LM Studio model active. Leave it untouched and wait for idle.'
    }
    $running = Probe "$($config.OLLAMA_URL)/api/ps"
    if ($running.models | Where-Object { $_.name -ne $config.OLLAMA_MODEL }) {
        throw 'A different Ollama model is active.'
    }
    $ollama = Find-Tool ollama "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe"
    if (!(Probe "$($config.OLLAMA_URL)/api/tags")) {
        Assert-Free 11434
        $env:OLLAMA_HOST = '127.0.0.1:11434'
        $env:OLLAMA_NUM_PARALLEL = '1'
        $env:OLLAMA_NO_CLOUD = '1'
        Start-Owned ollama $ollama 'serve'
        $null = Wait-Ready "$($config.OLLAMA_URL)/api/tags"
    }
}
$ttsPython = Join-Path $Runtime 'tts-env/Scripts/python.exe'
if ($config.TTS_PYTHON) { $ttsPython = $config.TTS_PYTHON }
if ((Test-Path $ttsPython) -and (Test-Path "$Runtime/kokoro-v1.0.onnx") -and (Test-Path "$Runtime/voices-v1.0.bin")) {
    try {
        if (!(Probe "$($config.TTS_URL)/health") -and $config.TTS_URL -eq 'http://127.0.0.1:8002') {
            Assert-Free 8002
            Start-Owned tts $ttsPython '-u tts.py'
            $null = Wait-Ready "$($config.TTS_URL)/health" @{} 15
        }
    } catch { Write-Warning 'Kokoro unavailable. Browser voice will be used.' }
}
if (!(Probe "$($config.STT_URL)/health")) {
    Assert-Free 8001
    $env:WHISPER_MODEL = $config.WHISPER_MODEL
    $sttPython = if ($config.STT_PYTHON) { $config.STT_PYTHON } else { Join-Path $Root '.venv/Scripts/python.exe' }
    Start-Owned stt $sttPython '-u stt.py'
    $null = Wait-Ready "$($config.STT_URL)/health" @{} 300
}
Push-Location $Root
try {
    & (Find-Tool node) --env-file=.env scripts/warmup.mjs
    if ($LASTEXITCODE) { throw 'LLM warmup failed. Check selected provider.' }
} finally { Pop-Location }
Start-Owned web (Find-Tool node) '--env-file=.env server.mjs'
$ready = Wait-Ready "http://127.0.0.1:$port/api/health" $headers
if (!$ready.ok) { throw 'Web đã chạy nhưng thiếu model hoặc service. Chạy health.ps1 và setup.ps1.' }
Write-Host "Sẵn sàng: http://localhost:$port (không cần đăng nhập)"
if ($OpenBrowser) { Start-Process "http://localhost:$port" }
