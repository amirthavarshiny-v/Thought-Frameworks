$ErrorActionPreference = 'Continue'
$checks = @(
    @{ Name='Authentication API'; Url='http://127.0.0.1:5001/api/health'; Port=5001 },
    @{ Name='Dashboard API'; Url='http://127.0.0.1:8000/api/health'; Port=8000 },
    @{ Name='Scenario API'; Url='http://127.0.0.1:8001/health'; Port=8001 },
    @{ Name='Test Case API'; Url='http://127.0.0.1:8002/health'; Port=8002 },
    @{ Name='Frontend'; Url='http://127.0.0.1:5173/'; Port=5173 },
    @{ Name='MongoDB'; Url=$null; Port=27017 }
)
Write-Host "`nThought Frameworks health check" -ForegroundColor Cyan
foreach ($check in $checks) {
    $portOk = Test-NetConnection 127.0.0.1 -Port $check.Port -WarningAction SilentlyContinue
    if (-not $portOk.TcpTestSucceeded) {
        Write-Host "[DOWN] $($check.Name) (port $($check.Port))" -ForegroundColor Red
        continue
    }
    if (-not $check.Url) {
        Write-Host "[OK]   $($check.Name) (port $($check.Port))" -ForegroundColor Green
        continue
    }
    try {
        $r = Invoke-WebRequest -Uri $check.Url -UseBasicParsing -TimeoutSec 4
        Write-Host "[OK]   $($check.Name) (HTTP $($r.StatusCode))" -ForegroundColor Green
    } catch {
        Write-Host "[PORT] $($check.Name) is listening, but its health URL failed: $($_.Exception.Message)" -ForegroundColor Yellow
    }
}
