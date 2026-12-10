param(
    [switch]$UsePostgres
)

$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$JavaExe = "C:\Program Files\Java\jdk-26.0.1\bin\java.exe"
$MvnCmd = Join-Path $env:USERPROFILE ".m2\wrapper\dists\apache-maven-3.9.6-bin\3311e1d4\apache-maven-3.9.6\bin\mvn.cmd"
$JarPath = Join-Path $Root "java-backend\target\elyra-backend-1.0.0.jar"

$AiDir = Join-Path $Root "ai-service"
$JavaDir = Join-Path $Root "java-backend"
$NodeDir = Join-Path $Root "node-api"
$FrontDir = Join-Path $Root "frontend"

# Stop any stale listeners on ELYRA ports (4000, 5173, 8001, 8085)
foreach ($port in @(4000, 5173, 8001, 8085)) {
    $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($c in $conns) {
        if ($c.OwningProcess -gt 4) {
            Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
        }
    }
}

Write-Host "Starting ELYRA Full-Stack Services..." -ForegroundColor Green

# 1. Build Java JAR once if missing
if (-not (Test-Path $JarPath)) {
    Write-Host "[BUILD] Building Java backend JAR..." -ForegroundColor Cyan
    Push-Location $JavaDir
    $env:JAVA_HOME = "C:\Program Files\Java\jdk-26.0.1"
    & $MvnCmd -o package -DskipTests
    Pop-Location
}

# 2. Detect PostgreSQL on 5432 unless -UsePostgres forced
$PgOpen = $false
if ($UsePostgres) {
    $PgOpen = $true
} else {
    try {
        $tcp = New-Object System.Net.Sockets.TcpClient
        $iar = $tcp.BeginConnect("127.0.0.1", 5432, $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne(400)) {
            $tcp.EndConnect($iar)
            $PgOpen = $true
        }
        $tcp.Close()
    } catch {
        $PgOpen = $false
    }
}

$ProfileLine = if ($PgOpen) { "" } else { "`$env:SPRING_PROFILES_ACTIVE = 'local'; " }
if ($PgOpen) {
    Write-Host "[DB] Using PostgreSQL on localhost:5432" -ForegroundColor Cyan
} else {
    Write-Host "[DB] PostgreSQL not detected on 5432; using local H2 PostgreSQL-compatibility database" -ForegroundColor Yellow
}

# 3. Launch all 4 services using -WorkingDirectory (safe with spaces in folder path)
Start-Process powershell -WorkingDirectory $AiDir -ArgumentList @("-NoExit", "-Command", "python -m uvicorn main:app --host 127.0.0.1 --port 8001")

$JavaCmd = "$ProfileLine& '$JavaExe' -jar 'target\elyra-backend-1.0.0.jar'"
Start-Process powershell -WorkingDirectory $JavaDir -ArgumentList @("-NoExit", "-Command", $JavaCmd)

Start-Process powershell -WorkingDirectory $NodeDir -ArgumentList @("-NoExit", "-Command", "npm run dev")

Start-Process powershell -WorkingDirectory $FrontDir -ArgumentList @("-NoExit", "-Command", "npm run dev")

Write-Host "Waiting for backend services to pass health checks..." -ForegroundColor Cyan
$endpoints = @(
    @{ Name = "Python AI"; Url = "http://127.0.0.1:8001/health" },
    @{ Name = "Java Auth"; Url = "http://127.0.0.1:8085/api/health" },
    @{ Name = "Node API "; Url = "http://127.0.0.1:4000/api/health" },
    @{ Name = "Frontend "; Url = "http://127.0.0.1:5173/" }
)

foreach ($ep in $endpoints) {
    $ok = $false
    for ($i = 0; $i -lt 30; $i++) {
        try {
            $resp = Invoke-WebRequest -Uri $ep.Url -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) {
                $ok = $true
                Write-Host "  [READY] $($ep.Name) -> $($ep.Url)" -ForegroundColor Green
                break
            }
        } catch {}
        Start-Sleep -Seconds 1
    }
    if (-not $ok) {
        Write-Host "  [WARN]  $($ep.Name) did not respond in time on $($ep.Url) - inspect its terminal window." -ForegroundColor Red
    }
}

Write-Host "`nOpen http://localhost:5173 in your browser." -ForegroundColor Green
