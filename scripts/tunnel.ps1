. "$PSScriptRoot/common.ps1"
$config = Read-Config
$headers = Auth-Headers $config
$health = Probe "http://127.0.0.1:$($config.PORT)/api/health" $headers
if (!$health.ok) { throw 'Hệ thống chưa sẵn sàng. Chạy start.ps1 và health.ps1.' }
$ngrok = Find-Tool ngrok "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe"
& $ngrok config check
if ($LASTEXITCODE) { throw 'Lấy token tại https://dashboard.ngrok.com/get-started/your-authtoken rồi chạy ngrok config add-authtoken <token> trong terminal riêng. Không commit token.' }
$configPaths = @((Join-Path $env:LOCALAPPDATA 'ngrok/ngrok.yml'), (Join-Path $env:USERPROFILE '.config/ngrok/ngrok.yml'), (Join-Path $env:USERPROFILE '.ngrok2/ngrok.yml'))
$hasToken = $false
foreach ($path in $configPaths) { if ((Test-Path $path) -and ((Get-Content $path -Raw) -match '(?m)^\s*authtoken:\s*[a-zA-Z0-9_\-]{10,}')) { $hasToken = $true } }
if (!$hasToken) { throw 'Chưa tìm thấy ngrok authtoken. Lấy token tại https://dashboard.ngrok.com/get-started/your-authtoken rồi cấu hình ngrok config add-authtoken <token> trong terminal riêng.' }
Write-Host 'Chỉ public web; nhấn Ctrl+C để dừng tunnel. Nếu thiếu authtoken, cấu hình từ dashboard ngrok trong terminal riêng.'
& $ngrok http "http://127.0.0.1:$($config.PORT)" --inspect=false
