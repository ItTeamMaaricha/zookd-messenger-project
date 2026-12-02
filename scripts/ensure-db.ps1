$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

function Test-TcpPort {
    param(
        [string]$HostName,
        [int]$Port,
        [int]$TimeoutMs = 500
    )
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect($HostName, $Port, $null, $null)
        if ($async.AsyncWaitHandle.WaitOne($TimeoutMs, $false)) {
            $client.EndConnect($async)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Get-DatabaseUrl {
    foreach ($envFile in @((Join-Path $RepoRoot "backend\.env"), (Join-Path $RepoRoot ".env"))) {
        if (Test-Path $envFile) {
            $line = Get-Content $envFile | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
            if ($line) {
                $val = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")
                if ($val) { return $val }
            }
        }
    }
    return $null
}

function Find-PostgresBin {
    $cmd = Get-Command "pg_ctl.exe" -ErrorAction SilentlyContinue
    if ($cmd) {
        return Split-Path $cmd.Source -Parent
    }

    $searchRoots = @(
        "C:\Program Files\PostgreSQL",
        "C:\Program Files (x86)\PostgreSQL"
    )
    foreach ($root in $searchRoots) {
        if (Test-Path $root) {
            $pgCtl = Get-ChildItem -Path $root -Filter "pg_ctl.exe" -Recurse -ErrorAction SilentlyContinue |
                Sort-Object FullName -Descending |
                Select-Object -First 1
            if ($pgCtl) {
                return $pgCtl.DirectoryName
            }
        }
    }
    return $null
}

$dbUrl = Get-DatabaseUrl
$targetPort = 5433
$isLocalDb = $true

if ($dbUrl) {
    try {
        $uri = [System.Uri]($dbUrl -replace '^postgresql://', 'http://' -replace '^postgres://', 'http://')
        if ($uri.Host -and $uri.Host -notin @("localhost", "127.0.0.1", "::1")) {
            $isLocalDb = $false
        }
        if ($uri.Port -gt 0) {
            $targetPort = $uri.Port
        }
    } catch {
        # Keep defaults if DATABASE_URL cannot be parsed as URI
    }
}

if (-not $isLocalDb) {
    Write-Host "Remote DATABASE_URL detected; skipping local PostgreSQL startup." -ForegroundColor Cyan
    exit 0
}

if (Test-TcpPort -HostName "127.0.0.1" -Port $targetPort) {
    Write-Host "PostgreSQL is already running on localhost:$targetPort." -ForegroundColor Green
    exit 0
}

$pgBin = Find-PostgresBin
if ($pgBin) {
    $pgData = Join-Path $RepoRoot "infrastructure\postgres\data"
    $pgLog = Join-Path $RepoRoot "infrastructure\postgres\logfile"
    $pgCtl = Join-Path $pgBin "pg_ctl.exe"
    $initDb = Join-Path $pgBin "initdb.exe"
    $createDb = Join-Path $pgBin "createdb.exe"

    if (-not (Test-TcpPort -HostName "127.0.0.1" -Port 5433)) {
        Write-Host "Starting local PostgreSQL on port 5433..." -ForegroundColor Cyan
        if (-not (Test-Path (Join-Path $pgData "PG_VERSION"))) {
            New-Item -ItemType Directory -Force -Path $pgData | Out-Null
            & $initDb -D $pgData -U messenger --auth=trust -E UTF8 --locale=C | Out-Null
        }

        $pidFile = Join-Path $pgData "postmaster.pid"
        if (Test-Path $pidFile) {
            Remove-Item -Force $pidFile -ErrorAction SilentlyContinue
        }

        # Start pg_ctl without -Wait (and poll TCP port below) so background postgres.exe never blocks PowerShell
        $pgArgs = @("-D", "`"$pgData`"", "-l", "`"$pgLog`"", "-o", "`"-p 5433`"", "start")
        Start-Process -FilePath $pgCtl -ArgumentList $pgArgs -WindowStyle Hidden | Out-Null

        for ($i = 0; $i -lt 20; $i++) {
            if (Test-TcpPort -HostName "127.0.0.1" -Port 5433) { break }
            Start-Sleep -Milliseconds 500
        }
    }

    if (Test-Path $createDb) {
        $prevPref = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        & $createDb -h localhost -p 5433 -U messenger -E UTF8 messenger_db *> $null
        $ErrorActionPreference = $prevPref
    }

    if (Test-TcpPort -HostName "127.0.0.1" -Port 5433) {
        Write-Host "Local PostgreSQL ready on port 5433." -ForegroundColor Green
        exit 0
    }
}

# Fallback: try Docker Compose postgres if Docker daemon is running
$dockerCmd = Get-Command "docker" -ErrorAction SilentlyContinue
if ($dockerCmd) {
    $dockerInfoOk = $false
    try {
        & docker info *> $null
        if ($LASTEXITCODE -eq 0) { $dockerInfoOk = $true }
    } catch {}

    if ($dockerInfoOk) {
        Write-Host "Starting PostgreSQL via Docker Compose (port 5432)..." -ForegroundColor Cyan
        & docker compose -f (Join-Path $RepoRoot "infrastructure\docker\docker-compose.yml") up -d postgres
        for ($i = 0; $i -lt 30; $i++) {
            if (Test-TcpPort -HostName "127.0.0.1" -Port 5432) {
                Write-Host "Docker PostgreSQL ready on port 5432." -ForegroundColor Green
                exit 0
            }
            Start-Sleep -Milliseconds 500
        }
    }
}

Write-Host ""
Write-Host "PostgreSQL is not running and no local pg_ctl.exe or running Docker daemon was found." -ForegroundColor Red
Write-Host "Choose one of the following options on Windows 10:" -ForegroundColor Yellow
Write-Host "  1. Install PostgreSQL for Windows (with server binaries / pg_ctl.exe), OR"
Write-Host "  2. Start Docker Desktop and run: pnpm docker:up (uses port 5432), OR"
Write-Host "  3. Set a cloud Neon.tech DATABASE_URL in .env and backend\.env."
Write-Host ""
exit 1
