. "$PSScriptRoot/common.ps1"
$config = Read-Config
Probe "http://127.0.0.1:$($config.PORT)/api/health" (Auth-Headers $config) | ConvertTo-Json
Probe "http://127.0.0.1:$($config.PORT)/api/pronunciation/capabilities" | ConvertTo-Json
Probe "$($config.STT_URL)/health" | ConvertTo-Json
Probe "$($config.TTS_URL)/health" | ConvertTo-Json
if ($config.LLM_PROVIDER -eq 'lmstudio') {
    & (Find-Tool lms "$HOME/.lmstudio/bin/lms.exe") ps
} else {
    Probe "$($config.OLLAMA_URL)/api/ps" | ConvertTo-Json -Depth 4
}
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) { nvidia-smi }
