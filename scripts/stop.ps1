. "$PSScriptRoot/common.ps1"
foreach ($name in @('ngrok', 'web', 'pronunciation', 'stt', 'tts', 'ollama')) {
    if ($name -eq 'ollama') {
        try { & "$PSScriptRoot/release.ps1" } catch { Write-Warning $_ }
    }
    $state = Join-Path $Runtime "$name.json"
    if (!(Test-Path $state)) { continue }
    $saved = Get-Content $state -Raw | ConvertFrom-Json
    $proc = Get-Process -Id $saved.pid -ErrorAction SilentlyContinue
    if (Test-OwnedProcess $saved) {
        if ($name -eq 'ollama') {
            $running = Probe 'http://127.0.0.1:11434/api/ps'
            if (!$running -or $running.models.Count) {
                Write-Warning 'Ollama still in use or unavailable. Leaving it running.'
                continue
            }
        }
        # The Windows venv launcher owns a child python.exe that holds the STT port.
        # Kill only this verified project process tree, never by process name.
        & taskkill.exe /PID $proc.Id /T /F | Out-Null
        if ($LASTEXITCODE) { throw "Không dừng được process tree $name." }
        $proc.WaitForExit(10000) | Out-Null
        Write-Host "Stopped $name"
    }
    Remove-Item -LiteralPath $state
}
