param([string]$Python = 'python')
$ErrorActionPreference = 'Stop'
$runtimePath = Join-Path (Split-Path $PSScriptRoot -Parent) '.runtime'
$ttsPython = Join-Path $runtimePath 'tts-env/Scripts/python.exe'
if (!(Test-Path $ttsPython)) {
    & $Python -m venv (Join-Path $runtimePath 'tts-env')
    if ($LASTEXITCODE) { throw 'TTS venv failed' }
}
& $ttsPython -m pip install kokoro-onnx==0.5.0
if ($LASTEXITCODE) { throw 'Kokoro installation failed' }
$assets = @{
    'kokoro-v1.0.onnx' = '7D5DF8ECF7D4B1878015A32686053FD0EEBE2BC377234608764CC0EF3636A6C5'
    'voices-v1.0.bin' = 'BCA610B8308E8D99F32E6FE4197E7EC01679264EFED0CAC9140FE9C29F1FBF7D'
}
foreach ($name in $assets.Keys) {
    $path = Join-Path $runtimePath $name
    if (Test-Path $path) {
        if ((Get-FileHash $path).Hash -ne $assets[$name]) { throw "Unexpected $name. Existing file retained." }
        continue
    }
    & curl.exe -fsSL --retry 2 "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$name" -o "$path.part"
    if ($LASTEXITCODE -or (Get-FileHash "$path.part").Hash -ne $assets[$name]) { throw "Invalid $name" }
    Move-Item -LiteralPath "$path.part" -Destination $path
}
