. "$PSScriptRoot/common.ps1"
$python = "$Runtime/pron/Scripts/python.exe"
if (!(Test-Path $python)) {
    py -3.11 -m venv "$Runtime/pron"
    if ($LASTEXITCODE) { throw 'Install Python 3.11' }
}
& $python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
if ($LASTEXITCODE) { throw 'CPU PyTorch failed' }
& $python -m pip install -r "$Root/pronunciation/requirements.txt"
if ($LASTEXITCODE) { throw 'Pronunciation dependencies failed' }
$dir = "$Runtime/phones"
New-Item -ItemType Directory -Force $dir | Out-Null
$base = 'https://huggingface.co/facebook/wav2vec2-lv-60-espeak-cv-ft/resolve/ae45363bf3413b374fecd9dc8bc1df0e24c3b7f4'
foreach ($name in 'config.json','vocab.json','preprocessor_config.json','pytorch_model.bin') {
    if (!(Test-Path "$dir/$name")) {
        curl.exe -fsSL --retry 3 "$base/$name" -o "$dir/$name.part"
        if ($LASTEXITCODE) { throw "Download failed for $name" }
        Move-Item -LiteralPath "$dir/$name.part" -Destination "$dir/$name"
    }
}
if ((Get-FileHash "$dir/pytorch_model.bin").Hash -ne '3173bde9e9ce490fa0f989e413c42f25bc1820c020adc1e6b9b87025b3cfcc5e') {
    throw 'Invalid checkpoint. Remove corrupted file before retrying.'
}
