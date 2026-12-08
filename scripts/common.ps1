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
    return $config
}
function Find-Tool($Name, $Fallback) {
    $command = Get-Command $Name -ErrorAction SilentlyContinue
    if ($command -and $command.Source -notlike '*WindowsApps*') { return $command.Source }
    if ($Fallback -and (Test-Path $Fallback)) { return $Fallback }
    throw "Thiếu $Name. Cài từ nguồn chính thức rồi chạy lại setup."
}
function Auth-Headers($Config) {
    return @{ Authorization = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('demo:' + $Config.DEMO_PASSWORD)); 'X-Demo-Request' = '1' }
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
function Start-Owned($Name, $File, $Arguments) {
    $state = Join-Path $Runtime "$Name.json"
    if (Test-Path $state) { throw "Đã có state $Name. Chạy stop.ps1 trước để kiểm tra và dọn state." }
    $proc = Start-Process -FilePath $File -ArgumentList $Arguments -WorkingDirectory $Root -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $Runtime "$Name.out.log") -RedirectStandardError (Join-Path $Runtime "$Name.err.log")
    @{ pid = $proc.Id; started = $proc.StartTime.ToUniversalTime().Ticks.ToString(); executable = [IO.Path]::GetFullPath($File); root = $Root } | ConvertTo-Json | Set-Content $state
    Write-Host "Started $Name (PID $($proc.Id))"
}
