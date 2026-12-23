# automator.ps1 - Master Automation Pipeline (Windows)

$ErrorActionPreference = "Stop"
$WorkspaceRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $WorkspaceRoot

Write-Host "Starting Automated Pipeline in $WorkspaceRoot..." -ForegroundColor Cyan

# 1. Install dependencies if backend/frontend exist
foreach ($app in @("backend", "frontend")) {
    $pkg = Join-Path $WorkspaceRoot "$app\package.json"
    if (Test-Path $pkg) {
        Write-Host "`nInstalling $app dependencies..." -ForegroundColor Yellow
        npm install --prefix $app
        if ($LASTEXITCODE -ne 0) { throw "npm install failed in $app" }
    } else {
        Write-Host "`nSkipping $app (no package.json found yet)." -ForegroundColor DarkGray
    }
}

# 2. Run Antigravity CLI headless generation if agy is installed and master-spec.md is present
$specPath = Join-Path $WorkspaceRoot "prompts\master-spec.md"
$agyCmd = Get-Command agy -ErrorAction SilentlyContinue
if ((Test-Path $specPath) -and $agyCmd) {
    $specText = Get-Content $specPath -Raw
    if ($specText -notmatch "Paste your KrikBuzz Live architectural blueprint here") {
        Write-Host "`nRunning Antigravity CLI generation..." -ForegroundColor Yellow
        agy -p "Implement the full specification in prompts/master-spec.md in this workspace." --mode accept-edits
        if ($LASTEXITCODE -ne 0) { throw "agy generation failed" }
    } else {
        Write-Host "`nSkipping Antigravity CLI (prompts/master-spec.md is still a placeholder)." -ForegroundColor DarkGray
    }
} elseif (-not $agyCmd) {
    Write-Host "`nSkipping Antigravity CLI ('agy' is not on PATH; run inside Antigravity App instead)." -ForegroundColor DarkGray
}

# 3. Run Claude Code automated refine & test pass (triggers .claude/hooks/sync-to-antigravity.cjs automatically)
$claudeCmd = Get-Command claude -ErrorAction SilentlyContinue
if ($claudeCmd -and ((Test-Path "backend\package.json") -or (Test-Path "frontend\package.json"))) {
    Write-Host "`nRunning Claude Code automated test & lint pass..." -ForegroundColor Yellow
    $prompt = "Review the codebase, run npm test and lint/build checks in backend and frontend where configured, and fix any failing tests or TypeScript errors."
    claude -p $prompt --permission-mode acceptEdits
    if ($LASTEXITCODE -ne 0) { throw "Claude Code pass failed" }
} else {
    Write-Host "`nSkipping Claude Code pass (no backend/frontend package.json or claude CLI missing)." -ForegroundColor DarkGray
}

# 4. Optional Docker Compose validation if Docker is installed and compose file exists
$dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
if ($dockerCmd -and ((Test-Path "docker-compose.yml") -or (Test-Path "compose.yaml"))) {
    Write-Host "`nValidating Docker Compose configuration..." -ForegroundColor Yellow
    docker compose config | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "docker compose config failed" }
}

# 5. Mirror workspace to D:\acciojob via robocopy (exit codes 0-7 indicate success)
$BackupTarget = "D:\acciojob"
if (-not (Test-Path $BackupTarget)) {
    New-Item -ItemType Directory -Path $BackupTarget -Force | Out-Null
}
Write-Host "`nMirroring workspace to $BackupTarget..." -ForegroundColor Yellow
robocopy $WorkspaceRoot $BackupTarget /MIR /XD node_modules .git .next dist build .claude-sync /NJH /NJS /NP
if ($LASTEXITCODE -ge 8) {
    throw "robocopy failed with exit code $LASTEXITCODE"
}

Write-Host "`nAutomation pipeline complete!" -ForegroundColor Green
