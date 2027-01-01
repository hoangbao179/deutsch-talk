$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$Runtime = Join-Path $Root '.runtime'
New-Item -ItemType Directory -Force $Runtime | Out-Null
function Read-Config {
    $config = @{}
    if (!(Test-Path (Join-Path $Root '.env'))) { throw 'Chạy scripts/setup.ps1 để tạo .env.' }
    foreach ($line in @((Get-Content (Join-Path $Root '.env.example')) + (Get-Content (Join-Path $Root '.env')))) {
        if ($line -match '^\s*([A-Z_]+)\s*=\s*(.*?)\s*$') { $config[$matches[1]] = $matches[2].Trim('"').Trim("'") }
    }
    if ($env:AI_PROFILE) { $config.AI_PROFILE=$env:AI_PROFILE.ToUpperInvariant() }
    if ($config.AI_PROFILE) {
        switch ($config.AI_PROFILE) {
            'ECO' { $config.LLM_PROVIDER='ollama'; $config.OLLAMA_MODEL='qwen3:4b'; $config.AI_MAX_CONTEXT=2048; $config.AI_IDLE_TTL_SECONDS=60 }
            'BALANCED' { $config.LLM_PROVIDER='lmstudio'; $config.LMSTUDIO_MODEL='qwen3-8b'; $config.AI_MAX_CONTEXT=8192; $config.AI_IDLE_TTL_SECONDS=300 }
            default { throw 'AI_PROFILE must be ECO or BALANCED.' }
        }
    }
    if ($config.LLM_PROVIDER -notin 'ollama','lmstudio') { throw 'Invalid LLM_PROVIDER' }
    foreach ($key in 'LMSTUDIO_URL','OLLAMA_URL','STT_URL','TTS_URL') {
        if ($config[$key] -notmatch '^http://(localhost|127\.0\.0\.1|\[::1\]):[0-9]+$') { throw "Expected loopback HTTP for $key" }
    }
    return $config
}
function Find-Tool($Name, $Fallback) {
    $command = Get-Command $Name -ErrorAction SilentlyContinue
    if ($command -and $command.Source -notlike '*WindowsApps*') { return $command.Source }
    if ($Fallback -and (Test-Path $Fallback)) { return $Fallback }
    throw "Thiếu $Name. Cài từ nguồn chính thức rồi chạy lại setup."
}
function Auth-Headers($Config) {
    return @{ 'X-Demo-Request' = '1' }
}
function Probe($Url, $Headers = @{}) {
    try { return Invoke-RestMethod -Uri $Url -Headers $Headers -TimeoutSec 5 } catch { return $null }
}
function Wait-Ready($Url, $Headers = @{}, $Seconds = 180) {
    $until = (Get-Date).AddSeconds($Seconds)
    do { $result = Probe $Url $Headers; if ($result) { return $result }; Start-Sleep -Seconds 2 } while ((Get-Date) -lt $until)
    throw "Chưa sẵn sàng: $Url. Xem log trong .runtime."
}
function Assert-Free($Port) {
    $client = [Net.Sockets.TcpClient]::new()
    try { $client.Connect('127.0.0.1', [int]$Port); throw "Port $Port đang được dùng; không dừng process khác tự động." }
    catch [Net.Sockets.SocketException] { } finally { $client.Dispose() }
}
function Test-OwnedProcess($Saved) {
    $proc = Get-Process -Id $Saved.pid -ErrorAction SilentlyContinue
    return ($proc -and $proc.Path -and $proc.StartTime -and $Saved.root -eq $Root -and
        $proc.Path -eq $Saved.executable -and $proc.StartTime.ToUniversalTime().Ticks.ToString() -eq $Saved.started)
}
function Start-Owned($Name, $File, $Arguments) {
    $state = Join-Path $Runtime "$Name.json"
    if (Test-Path $state) {
        $saved = Get-Content $state -Raw | ConvertFrom-Json
        if (Test-OwnedProcess $saved) { throw "Already running: $Name" }
        Move-Item -LiteralPath $state -Destination "$state.stale-$([guid]::NewGuid())"
    }
    $proc = Start-Process -FilePath $File -ArgumentList $Arguments -WorkingDirectory $Root -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $Runtime "$Name.out.log") -RedirectStandardError (Join-Path $Runtime "$Name.err.log")
    if ($Name -in @('stt', 'tts', 'pronunciation')) {
        try { $proc.PriorityClass = 'BelowNormal' } catch { }
    }
    $record = @{ pid = $proc.Id; started = $proc.StartTime.ToUniversalTime().Ticks.ToString(); executable = [IO.Path]::GetFullPath($File); root = $Root }
    if ($Name -eq 'ollama') { $record.model=$config.OLLAMA_MODEL; $record.endpoint=$config.OLLAMA_URL }
    $record | ConvertTo-Json | Set-Content $state
    Write-Host "Started $Name (PID $($proc.Id))"
}
