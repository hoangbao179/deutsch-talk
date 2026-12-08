param([switch]$SkipModels)
. "$PSScriptRoot/common.ps1"
Set-Location $Root
function Ensure-Tool($Name, $Fallback, $Package) {
    try { return Find-Tool $Name $Fallback } catch {
        if (!(Get-Command winget -ErrorAction SilentlyContinue)) { throw "Thiếu $Name và WinGet. Cài $Package từ trang chính thức." }
        & winget install --exact --id $Package --scope user --accept-package-agreements --accept-source-agreements --silent --disable-interactivity
        if ($LASTEXITCODE) { throw "Không cài được $Package. Cài thủ công từ nguồn chính thức rồi chạy lại setup." }
        $env:PATH = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
        return Find-Tool $Name $Fallback
    }
}
$drive = Get-PSDrive -Name ([IO.Path]::GetPathRoot($Root).TrimEnd('\').TrimEnd(':'))
if ($drive.Free -lt 8GB) { throw 'Cần ít nhất 8 GB trống để cài dependencies và models.' }
Write-Host "PowerShell $($PSVersionTable.PSVersion); disk free $([math]::Round($drive.Free/1GB,1)) GiB"
try { Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,FreePhysicalMemory,TotalVisibleMemorySize | Format-List; Get-CimInstance Win32_Processor | Select-Object Name | Format-List } catch { Write-Warning 'Không đọc được CIM; môi trường hạn chế quyền.' }
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) { nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv }
git --version
npm --version
$node = Find-Tool node
if ([int]((& $node --version).TrimStart('v').Split('.')[0]) -lt 22) { throw 'Cần Node.js 22+.' }
if (!(Test-Path .env)) { (Get-Content .env.example -Raw).Replace('change-this-to-a-long-random-password', 'GEMDeutschDemo2026') | Set-Content .env }
$config = Read-Config
$python = Ensure-Tool python "$env:LOCALAPPDATA\Programs\Python\Python311\python.exe" Python.Python.3.11
if (!(Test-Path .venv/Scripts/python.exe)) { & $python -m venv .venv; if ($LASTEXITCODE) { throw 'Không tạo được venv.' } }
& ./.venv/Scripts/python.exe -m pip install -r requirements.txt
if ($LASTEXITCODE) { throw 'pip install thất bại.' }
$ollama = Ensure-Tool ollama "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" Ollama.Ollama
if (!(Probe "$($config.OLLAMA_URL)/api/tags")) {
    Assert-Free 11434
    $env:OLLAMA_HOST = '127.0.0.1:11434'
    Start-Owned ollama $ollama 'serve'
    $null = Wait-Ready "$($config.OLLAMA_URL)/api/tags"
}
if (!$SkipModels) {
    $models = Probe "$($config.OLLAMA_URL)/api/tags"
    if ($config.OLLAMA_MODEL -notin @($models.models.name)) { & $ollama pull $config.OLLAMA_MODEL; if ($LASTEXITCODE) { throw 'Không tải được Qwen.' } }
    $env:WHISPER_MODEL = $config.WHISPER_MODEL
    & ./.venv/Scripts/python.exe -c 'import os; from faster_whisper import WhisperModel; WhisperModel(os.environ.get("WHISPER_MODEL", "small"), device="cpu", compute_type="int8")'
    if ($LASTEXITCODE) { throw 'Không tải hoặc nạp được Whisper.' }
}
Write-Host 'Setup hoàn tất. Chạy .\scripts\start.ps1'
