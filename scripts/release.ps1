. "$PSScriptRoot/common.ps1"
$config = Read-Config
$lab = Join-Path $Runtime 'pronunciation.json'
if ((Test-Path $lab) -and (Test-OwnedProcess (Get-Content $lab -Raw | ConvertFrom-Json)) -and
    $config.PRONUNCIATION_URL -match '^http://127\.0\.0\.1:[0-9]+$') {
    try { Invoke-RestMethod "$($config.PRONUNCIATION_URL)/release" -Method Post -Headers @{'X-Lingua'='1'} -TimeoutSec 6 }
    catch { Write-Warning 'Pronunciation busy or offline.' }
}
$sttState = Join-Path $Runtime 'stt.json'
if ((Test-Path $sttState) -and (Test-OwnedProcess (Get-Content $sttState -Raw | ConvertFrom-Json)) -and
    $config.STT_URL -match '^http://(localhost|127\.0\.0\.1):[0-9]+$') {
    try { $null = Invoke-RestMethod "$($config.STT_URL)/release" -Method Post -Headers @{'X-Lingua'='1'} -TimeoutSec 6 }
    catch { Write-Warning 'STT busy or offline.' }
}
$lmState = Join-Path $Runtime 'lm-owner.json'
if ((Test-Path $lmState) -and (Probe "$($config.LMSTUDIO_URL)/v1/models")) {
    & (Find-Tool node) (Join-Path $PSScriptRoot 'release.mjs')
    if ($LASTEXITCODE) { throw 'Failed to release managed LM Studio session.' }
}
# Do not send keep_alive=0 to an external Ollama daemon.
$state = Join-Path $Runtime 'ollama.json'
if (Test-Path $state) {
    $saved = Get-Content $state -Raw | ConvertFrom-Json
    if ((Test-OwnedProcess $saved) -and $saved.model -and $saved.endpoint -eq 'http://127.0.0.1:11434') {
        $listener = Get-NetTCPConnection -State Listen -LocalPort 11434 -ErrorAction SilentlyContinue
        if ($saved.pid -in @($listener.OwningProcess)) {
            $loaded = Probe 'http://127.0.0.1:11434/api/ps'
            if ($saved.model -notin @($loaded.models.name)) { return }
            $payload = @{ model=$saved.model; keep_alive=0; stream=$false } | ConvertTo-Json
            $null = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/generate' -Method Post -ContentType 'application/json' -Body $payload -TimeoutSec 15
            Write-Host 'Managed Ollama model released.'
        }
    }
}
