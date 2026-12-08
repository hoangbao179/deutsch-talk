. "$PSScriptRoot/common.ps1"
$config = Read-Config
Probe "http://127.0.0.1:$($config.PORT)/api/health" (Auth-Headers $config) | ConvertTo-Json
Probe "$($config.STT_URL)/health" | ConvertTo-Json
$ollama = Find-Tool ollama "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe"
& $ollama list
& $ollama ps
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) { nvidia-smi }
