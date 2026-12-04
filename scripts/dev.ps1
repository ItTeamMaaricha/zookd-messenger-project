$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $RepoRoot

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   Launching Zookd Messenger Full-Stack Dev (Windows 10)  " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Auto-detect and configure Android SDK on Windows
if (-not $env:ANDROID_HOME) {
    $candidateSdks = @(
        (Join-Path $env:LOCALAPPDATA "Android\Sdk"),
        (Join-Path $env:USERPROFILE "Android\Sdk")
    )
    foreach ($sdk in $candidateSdks) {
        if ($sdk -and (Test-Path $sdk)) {
            $env:ANDROID_HOME = $sdk
            break
        }
    }
}
if ($env:ANDROID_HOME) {
    $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
    $platformTools = Join-Path $env:ANDROID_HOME "platform-tools"
    $emulatorDir = Join-Path $env:ANDROID_HOME "emulator"
    $env:PATH = "$platformTools;$emulatorDir;$env:PATH"
}

# 2. Ensure root .env and backend\.env exist without clobbering newer edits
$createdFreshEnv = $false
if (-not (Test-Path ".env") -and -not (Test-Path "backend\.env")) {
    Write-Host "Creating .env from .env.example..." -ForegroundColor Yellow
    Copy-Item ".env.example" ".env"
    Copy-Item -Force ".env" "backend\.env"
    $createdFreshEnv = $true
} elseif (-not (Test-Path ".env") -and (Test-Path "backend\.env")) {
    Copy-Item -Force "backend\.env" ".env"
} elseif ((Test-Path ".env") -and -not (Test-Path "backend\.env")) {
    Copy-Item -Force ".env" "backend\.env"
} else {
    $rootTime = (Get-Item ".env").LastWriteTimeUtc
    $backendTime = (Get-Item "backend\.env").LastWriteTimeUtc
    if ($backendTime -gt $rootTime) {
        Copy-Item -Force "backend\.env" ".env"
    } elseif ($rootTime -gt $backendTime) {
        Copy-Item -Force ".env" "backend\.env"
    }
}

# 3. Check and start local PostgreSQL (or Docker / skip if remote)
& (Join-Path $RepoRoot "scripts\ensure-db.ps1")
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

# If .env was freshly created from .env.example (which defaults to 5432),
# align port with 5433 if local pg_ctl started on 5433 and 5432 is not listening.
if ($createdFreshEnv) {
    $client5432 = New-Object System.Net.Sockets.TcpClient
    $has5432 = $false
    try {
        $ar = $client5432.BeginConnect("127.0.0.1", 5432, $null, $null)
        if ($ar.AsyncWaitHandle.WaitOne(300, $false)) {
            $client5432.EndConnect($ar)
            $has5432 = $true
        }
    } catch {} finally { $client5432.Close() }

    $client5433 = New-Object System.Net.Sockets.TcpClient
    $has5433 = $false
    try {
        $ar = $client5433.BeginConnect("127.0.0.1", 5433, $null, $null)
        if ($ar.AsyncWaitHandle.WaitOne(300, $false)) {
            $client5433.EndConnect($ar)
            $has5433 = $true
        }
    } catch {} finally { $client5433.Close() }

    if ($has5433 -and -not $has5432) {
        (Get-Content ".env") -replace 'localhost:5432', 'localhost:5433' | Set-Content ".env"
        Copy-Item -Force ".env" "backend\.env"
    }
}

# 4. Build shared packages and generate Prisma Client
Write-Host "Building shared contracts and API SDK..." -ForegroundColor Cyan
pnpm --filter @messenger/shared build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

pnpm --filter @messenger/api-client build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

pnpm --filter @messenger/backend db:generate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 5. Sync Database Schema and Seed Data
Write-Host "Syncing database schema & test records..." -ForegroundColor Cyan
Push-Location (Join-Path $RepoRoot "backend")
try {
    pnpm exec prisma db push --skip-generate
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    pnpm run db:seed
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}
Write-Host "Database ready & seeded with demo accounts!" -ForegroundColor Green

Write-Host ""
Write-Host "Launching Application Services:" -ForegroundColor Cyan
Write-Host "   Backend API & WebSockets: http://localhost:4000"
Write-Host "   Swagger Documentation:    http://localhost:4000/api-docs"
Write-Host "   Web Application:          http://localhost:5173"
Write-Host "   Admin Panel (Next.js):    http://localhost:3001"
Write-Host "   Mobile (Expo Metro):      http://localhost:8081"
Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

# 6. Launch all services concurrently with Turborepo
pnpm turbo run dev
