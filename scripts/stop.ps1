. "$PSScriptRoot/common.ps1"
foreach ($name in @('ngrok', 'web', 'stt', 'ollama')) {
    $state = Join-Path $Runtime "$name.json"
    if (!(Test-Path $state)) { continue }
    $saved = Get-Content $state -Raw | ConvertFrom-Json
    $proc = Get-Process -Id $saved.pid -ErrorAction SilentlyContinue
    if ($proc) {
        if ($saved.root -ne $Root -or $proc.StartTime.ToUniversalTime().Ticks.ToString() -ne $saved.started -or $proc.Path -ne $saved.executable) { throw "PID $($saved.pid) không khớp process đã khởi tạo; từ chối dừng." }
        # The Windows venv launcher owns a child python.exe that holds the STT port.
        # Kill only this verified project process tree, never by process name.
        & taskkill.exe /PID $proc.Id /T /F | Out-Null
        if ($LASTEXITCODE) { throw "Không dừng được process tree $name." }
        $proc.WaitForExit(10000) | Out-Null
        Write-Host "Stopped $name"
    }
    Remove-Item -LiteralPath $state
}
