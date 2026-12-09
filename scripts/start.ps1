param([switch]$OpenBrowser)
. "$PSScriptRoot/common.ps1"
$config = Read-Config
$port = if ($config.PORT) { [int]$config.PORT } else { 31789 }
$headers = Auth-Headers $config
$existing = Probe "http://127.0.0.1:$port/api/health" $headers
if ($existing -and $existing.ok) {
    Write-Host "Đã sẵn sàng: http://localhost:$port"
    if ($OpenBrowser) { Start-Process "http://localhost:$port" }
    return
}
Assert-Free $port
$ollama = Find-Tool ollama "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe"
if (!(Probe "$($config.OLLAMA_URL)/api/tags")) {
    Assert-Free 11434
    $env:OLLAMA_HOST = '127.0.0.1:11434'
    Start-Owned ollama $ollama 'serve'
    $null = Wait-Ready "$($config.OLLAMA_URL)/api/tags"
}
if (!(Probe "$($config.STT_URL)/health")) {
    Assert-Free 8001
    $env:WHISPER_MODEL = $config.WHISPER_MODEL
    Start-Owned stt (Join-Path $Root '.venv/Scripts/python.exe') '-u stt.py'
    $null = Wait-Ready "$($config.STT_URL)/health" @{} 300
}
Push-Location $Root
try {
    & (Find-Tool node) --env-file=.env scripts/warmup.mjs
    if ($LASTEXITCODE) { throw 'Ollama chưa inference được. Xem health.ps1 và log Ollama.' }
} finally { Pop-Location }
Start-Owned web (Find-Tool node) '--env-file=.env server.mjs'
$ready = Wait-Ready "http://127.0.0.1:$port/api/health" $headers
if (!$ready.ok) { throw 'Web đã chạy nhưng thiếu model hoặc service. Chạy health.ps1 và setup.ps1.' }
Write-Host "Sẵn sàng: http://localhost:$port (không cần đăng nhập)"
if ($OpenBrowser) { Start-Process "http://localhost:$port" }
