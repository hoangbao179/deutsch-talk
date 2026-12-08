. "$PSScriptRoot/common.ps1"
Set-Location $Root
& (Find-Tool node) --env-file=.env scripts/benchmark.mjs
if ($LASTEXITCODE) { throw 'Benchmark thất bại.' }
