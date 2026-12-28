$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

Write-Host "`n=== Thought Frameworks setup ===" -ForegroundColor Cyan

if (-not (Get-Command py -ErrorAction SilentlyContinue)) {
    throw "Python Launcher (py) was not found. Install Python from https://www.python.org/downloads/windows/ and enable the Python Launcher."
}
if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "Node.js/npm was not found. Install the current Node.js LTS release from https://nodejs.org/ and reopen PowerShell."
}

$PythonVersion = $null
foreach ($candidate in @('3.14','3.13','3.12','3.15')) {
    & py "-$candidate" -c "import sys; print(sys.version)" *> $null
    if ($LASTEXITCODE -eq 0) { $PythonVersion = $candidate; break }
}
if (-not $PythonVersion) { throw "No supported Python installation was found. Install Python 3.14 or 3.13." }
Write-Host "Using Python $PythonVersion through the Python Launcher." -ForegroundColor Green

$Services = @(
    @{ Name = 'Dashboard'; Path = 'backend'; Requirements = 'requirements.txt' },
    @{ Name = 'Scenario'; Path = 'services\scenario'; Requirements = 'requirements.txt' },
    @{ Name = 'Test Case'; Path = 'services\testcase'; Requirements = 'requirements.txt' }
)
foreach ($service in $Services) {
    $dir = Join-Path $Root $service.Path
    $venv = Join-Path $dir '.venv'
    $python = Join-Path $venv 'Scripts\python.exe'
    if (-not (Test-Path $python)) {
        Write-Host "Creating $($service.Name) Python environment..." -ForegroundColor Yellow
        & py "-$PythonVersion" -m venv $venv
        if ($LASTEXITCODE -ne 0) { throw "Could not create Python environment for $($service.Name)." }
    }
    Write-Host "Installing $($service.Name) Python dependencies..." -ForegroundColor Yellow
    & $python -m pip install --upgrade pip
    if ($LASTEXITCODE -ne 0) { throw "pip upgrade failed for $($service.Name)." }
    & $python -m pip install -r (Join-Path $dir $service.Requirements)
    if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed for $($service.Name). Review the pip error above." }
}

$envFiles = @(
    @{ Example = 'backend\.env.example'; Actual = 'backend\.env' },
    @{ Example = 'services\scenario\.env.example'; Actual = 'services\scenario\.env' },
    @{ Example = 'services\testcase\.env.example'; Actual = 'services\testcase\.env' },
    @{ Example = 'services\auth\.env.example'; Actual = 'services\auth\.env' }
)
foreach ($item in $envFiles) {
    $actual = Join-Path $Root $item.Actual
    if (-not (Test-Path $actual)) {
        Copy-Item (Join-Path $Root $item.Example) $actual
        Write-Host "Created $($item.Actual)" -ForegroundColor Green
    }
}

# Generate the BrowserStack credential-encryption key when it is not configured.
$scenarioEnv = Join-Path $Root 'services\scenario\.env'
$scenarioEnvText = Get-Content $scenarioEnv -Raw
if ($scenarioEnvText -notmatch '(?m)^BROWSERSTACK_TOKEN_ENCRYPTION_KEY=.+$') {
    $scenarioPython = Join-Path $Root 'services\scenario\.venv\Scripts\python.exe'
    $browserStackKey = (& $scenarioPython -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())").Trim()
    if ($LASTEXITCODE -ne 0 -or -not $browserStackKey) { throw "Could not generate the BrowserStack encryption key." }
    if ($scenarioEnvText -notmatch '(?m)^BROWSERSTACK_TOKEN_ENCRYPTION_KEY=') {
        Add-Content -Path $scenarioEnv -Value "`nBROWSERSTACK_TOKEN_ENCRYPTION_KEY=$browserStackKey"
    } else {
        $scenarioEnvText = [regex]::Replace($scenarioEnvText, '(?m)^BROWSERSTACK_TOKEN_ENCRYPTION_KEY=.*$', "BROWSERSTACK_TOKEN_ENCRYPTION_KEY=$browserStackKey")
        Set-Content -Path $scenarioEnv -Value $scenarioEnvText -NoNewline
    }
    Write-Host "Generated BrowserStack credential-encryption key." -ForegroundColor Green
}

# Generate a private JWT secret only when the example placeholder is still present.
$authEnv = Join-Path $Root 'services\auth\.env'
$authText = Get-Content $authEnv -Raw
if ($authText -match 'JWT_SECRET=replace_this_with_a_long_random_secret') {
    $bytes = New-Object byte[] 48
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    $secret = [Convert]::ToBase64String($bytes)
    $authText = $authText.Replace('JWT_SECRET=replace_this_with_a_long_random_secret', "JWT_SECRET=$secret")
    Set-Content -Path $authEnv -Value $authText -NoNewline
}

Write-Host "Installing shared frontend dependencies..." -ForegroundColor Yellow
Push-Location $Root
npm ci
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "Frontend npm dependency installation failed." }
Pop-Location

Write-Host "Installing authentication backend dependencies..." -ForegroundColor Yellow
Push-Location (Join-Path $Root 'services\auth')
npm ci
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "Authentication backend npm dependency installation failed." }
Pop-Location

Write-Host "`nSetup completed." -ForegroundColor Green
Write-Host "Python: $PythonVersion | Node: $(& node --version) | npm: $(& npm --version)"
Write-Host "MongoDB must be running on 127.0.0.1:27017. Add your Gemini API key to both AI service .env files before generating content."
Write-Host "Next command: .\start-all.ps1" -ForegroundColor Cyan
