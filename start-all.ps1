$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

function Test-ListeningPort([int]$Port) {
    return [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1)
}
function Assert-PortFree([int]$Port, [string]$Name) {
    if (Test-ListeningPort $Port) {
        $listener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
        $process = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
        $procName = if ($process) { $process.ProcessName } else { 'unknown process' }
        throw "Port $Port required by $Name is already in use by $procName (PID $($listener.OwningProcess)). Close that application and run .\start-all.ps1 again. Nothing was terminated automatically."
    }
}
function Start-ServiceWindow([string]$Title, [string]$WorkingDirectory, [string]$Command) {
    $fullPath = Join-Path $Root $WorkingDirectory
    $line = "`$Host.UI.RawUI.WindowTitle = '$Title'; Set-Location -LiteralPath '$fullPath'; $Command"
    Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoExit','-ExecutionPolicy','Bypass','-Command',$line) | Out-Null
}
function Wait-Http([string]$Name, [string]$Url, [int]$Seconds = 40) {
    for ($i = 0; $i -lt $Seconds; $i++) {
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) {
                Write-Host "[OK] $Name -> $Url" -ForegroundColor Green
                return
            }
        } catch { Start-Sleep -Seconds 1 }
    }
    Write-Warning "$Name did not respond within $Seconds seconds. Check its PowerShell window for the startup error."
}

$required = @(
    @{ Port = 5001; Name = 'Authentication backend' },
    @{ Port = 8000; Name = 'Dashboard backend' },
    @{ Port = 8001; Name = 'Scenario backend' },
    @{ Port = 8002; Name = 'Test Case backend' },
    @{ Port = 5173; Name = 'Frontend' }
)
foreach ($item in $required) { Assert-PortFree $item.Port $item.Name }

$mongo = Test-NetConnection 127.0.0.1 -Port 27017 -WarningAction SilentlyContinue
if (-not $mongo.TcpTestSucceeded) {
    throw "MongoDB is not reachable on 127.0.0.1:27017. Start the Windows MongoDB service, then retry."
}

$pythonPaths = @(
    'backend\.venv\Scripts\python.exe',
    'services\scenario\.venv\Scripts\python.exe',
    'services\testcase\.venv\Scripts\python.exe'
)
foreach ($p in $pythonPaths) { if (-not (Test-Path (Join-Path $Root $p))) { throw "Missing $p. Run .\install.ps1 first." } }
if (-not (Test-Path (Join-Path $Root 'node_modules'))) { throw "Frontend dependencies are missing. Run .\install.ps1 first." }
if (-not (Test-Path (Join-Path $Root 'services\auth\node_modules'))) { throw "Auth dependencies are missing. Run .\install.ps1 first." }

Write-Host "Starting Thought Frameworks services..." -ForegroundColor Cyan
Start-ServiceWindow 'Thought Frameworks - Auth API (5001)' 'services\auth' 'npm start'
Start-ServiceWindow 'Thought Frameworks - Dashboard API (8000)' 'backend' '& .\.venv\Scripts\python.exe -m uvicorn app.main:app --env-file .env --host 127.0.0.1 --port 8000'
Start-ServiceWindow 'Thought Frameworks - Scenario API (8001)' 'services\scenario' '& .\.venv\Scripts\python.exe -m uvicorn app.main:app --env-file .env --host 127.0.0.1 --port 8001'
Start-ServiceWindow 'Thought Frameworks - Test Case API (8002)' 'services\testcase' '& .\.venv\Scripts\python.exe -m uvicorn app.main:app --env-file .env --host 127.0.0.1 --port 8002'
Start-ServiceWindow 'Thought Frameworks - Frontend (5173)' '.' 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort'

Start-Sleep -Seconds 2
Wait-Http 'Authentication API' 'http://127.0.0.1:5001/api/health'
Wait-Http 'Dashboard API' 'http://127.0.0.1:8000/api/health'
Wait-Http 'Scenario API' 'http://127.0.0.1:8001/health'
Wait-Http 'Test Case API' 'http://127.0.0.1:8002/health'
Wait-Http 'Frontend' 'http://127.0.0.1:5173/'

Write-Host "`nOpen Thought Frameworks: http://127.0.0.1:5173" -ForegroundColor Green
Write-Host "Run .\check-health.ps1 at any time to recheck all services." -ForegroundColor Cyan
