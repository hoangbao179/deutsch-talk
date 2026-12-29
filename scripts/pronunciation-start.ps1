. "$PSScriptRoot/common.ps1"
$config = Read-Config
foreach ($key in $config.Keys) {
    if ($key -like 'PRONUNCIATION_*') { Set-Item "Env:$key" $config[$key] }
}
$url = $config.PRONUNCIATION_URL
if ($url -notmatch '^http://127\.0\.0\.1:[0-9]+$') { throw 'Expected loopback pronunciation URL' }
if ((Probe "$url/health").version -like 'openpronounce-*') { return }
Assert-Free ([uri]$url).Port
Start-Owned pronunciation "$Runtime/pron/Scripts/python.exe" '-u pronunciation/server.py'
$null = Wait-Ready "$url/health" @{} 15
