# Setup Scout Bot as Windows Scheduled Task
# Runs every 20 minutes using your Nigerian IP (trusted by Akamai)

Write-Host "=== SETUP SCOUT BOT CRON (Windows Scheduled Task) ===" -ForegroundColor Cyan
Write-Host ""

# Check if running as Administrator
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    Write-Host "⚠️  This script needs Administrator privileges to create scheduled tasks." -ForegroundColor Yellow
    Write-Host "   Right-click PowerShell and select 'Run as Administrator', then run this script again." -ForegroundColor Yellow
    exit 1
}

# Get current directory
$workersPath = Get-Location
$scriptPath = Join-Path $workersPath "run-scout.ps1"

# Check if workers directory
if (-not (Test-Path "package.json")) {
    Write-Host "❌ Not in workers directory!" -ForegroundColor Red
    Write-Host "   cd to e:\coach-main\coach-main\workers first" -ForegroundColor Yellow
    exit 1
}

# Check if built
if (-not (Test-Path "dist\bots\scout.js")) {
    Write-Host "❌ Scout bot not built!" -ForegroundColor Red
    Write-Host "   Run: npm run build" -ForegroundColor Yellow
    exit 1
}

# Check if .env exists
if (-not (Test-Path ".env")) {
    Write-Host "❌ .env file missing!" -ForegroundColor Red
    Write-Host "   Copy .env.example to .env and configure" -ForegroundColor Yellow
    exit 1
}

Write-Host "✅ Prerequisites check passed" -ForegroundColor Green
Write-Host ""

# Create wrapper script
Write-Host "Creating wrapper script..." -ForegroundColor Cyan

$wrapperScript = @"
# Scout Bot Runner
# This script is called by Task Scheduler every 20 minutes

Set-Location "$workersPath"

# Load .env
Get-Content .env | ForEach-Object {
    if (`$_ -match '^([^=]+)=(.*)$') {
        [Environment]::SetEnvironmentVariable(`$matches[1], `$matches[2], 'Process')
    }
}

# Run scout
& node dist/bots/scout.js

# Log completion
Add-Content -Path "logs\scout-cron.log" -Value "`$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') - Scout completed"
"@

$wrapperScript | Out-File -FilePath $scriptPath -Encoding UTF8
Write-Host "✅ Wrapper script created: $scriptPath" -ForegroundColor Green
Write-Host ""

# Create logs directory
$logsPath = Join-Path $workersPath "logs"
if (-not (Test-Path $logsPath)) {
    New-Item -ItemType Directory -Path $logsPath | Out-Null
    Write-Host "✅ Created logs directory" -ForegroundColor Green
}

# Create scheduled task
Write-Host "Creating scheduled task..." -ForegroundColor Cyan

$taskName = "CoachScoutBot"

# Remove existing task if it exists
$existingTask = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existingTask) {
    Write-Host "⚠️  Task '$taskName' already exists. Removing..." -ForegroundColor Yellow
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
}

# Task action
$action = New-ScheduledTaskAction `
    -Execute "PowerShell.exe" `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$scriptPath`"" `
    -WorkingDirectory $workersPath

# Task trigger (every 20 minutes)
$trigger = New-ScheduledTaskTrigger `
    -Once `
    -At (Get-Date) `
    -RepetitionInterval (New-TimeSpan -Minutes 20) `
    -RepetitionDuration ([TimeSpan]::MaxValue)

# Task settings
$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -RunOnlyIfNetworkAvailable `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 10)

# Task principal (run whether user is logged on or not)
$principal = New-ScheduledTaskPrincipal `
    -UserId $env:USERNAME `
    -LogonType S4U `
    -RunLevel Highest

# Register task
Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Principal $principal `
    -Description "Coach Scout Bot - Runs every 20 minutes to crawl coach.com product URLs" | Out-Null

Write-Host "✅ Scheduled task created: $taskName" -ForegroundColor Green
Write-Host ""

# Test run
Write-Host "Testing scout bot..." -ForegroundColor Cyan
Write-Host "This will take 2-5 minutes..." -ForegroundColor Gray
Write-Host ""

try {
    & node dist/bots/scout.js
    Write-Host ""
    Write-Host "✅ Scout test run completed!" -ForegroundColor Green
}
catch {
    Write-Host ""
    Write-Host "❌ Scout test run failed!" -ForegroundColor Red
    Write-Host "   Error: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host ""
    Write-Host "   Fix the error, then run this script again." -ForegroundColor Yellow
    exit 1
}

Write-Host ""
Write-Host "=== SETUP COMPLETE ===" -ForegroundColor Green
Write-Host ""
Write-Host "Scout bot will now run every 20 minutes automatically." -ForegroundColor Cyan
Write-Host ""
Write-Host "Task details:" -ForegroundColor Yellow
Write-Host "  Name: $taskName" -ForegroundColor White
Write-Host "  Schedule: Every 20 minutes" -ForegroundColor White
Write-Host "  Working Directory: $workersPath" -ForegroundColor White
Write-Host "  Log File: $logsPath\scout-cron.log" -ForegroundColor White
Write-Host ""

Write-Host "To manage the task:" -ForegroundColor Yellow
Write-Host "  View: Get-ScheduledTask -TaskName '$taskName'" -ForegroundColor White
Write-Host "  Run now: Start-ScheduledTask -TaskName '$taskName'" -ForegroundColor White
Write-Host "  Disable: Disable-ScheduledTask -TaskName '$taskName'" -ForegroundColor White
Write-Host "  Enable: Enable-ScheduledTask -TaskName '$taskName'" -ForegroundColor White
Write-Host "  Remove: Unregister-ScheduledTask -TaskName '$taskName'" -ForegroundColor White
Write-Host ""

Write-Host "To view logs:" -ForegroundColor Yellow
Write-Host "  Get-Content $logsPath\scout-cron.log -Tail 20" -ForegroundColor White
Write-Host ""

Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "  1. Keep your PC running (or set to never sleep)" -ForegroundColor White
Write-Host "  2. Check logs in 20 minutes to verify first run" -ForegroundColor White
Write-Host "  3. Set up other bots on GitHub Actions (.github/workflows/bots.yml)" -ForegroundColor White
Write-Host "  4. Add secrets to GitHub repository settings" -ForegroundColor White
Write-Host ""

Write-Host "GitHub Secrets needed:" -ForegroundColor Yellow
Write-Host "  - DATABASE_URL" -ForegroundColor White
Write-Host "  - AGENT_API_KEY" -ForegroundColor White
Write-Host "  - CLOUDINARY_API_KEY" -ForegroundColor White
Write-Host "  - CLOUDINARY_API_SECRET" -ForegroundColor White
Write-Host "  - LLM_API_KEY" -ForegroundColor White
Write-Host "  - RESEND_API_KEY" -ForegroundColor White
Write-Host "  - INDEXNOW_KEY (optional)" -ForegroundColor White
Write-Host "  - GOOGLE_SERVICE_ACCOUNT_JSON (optional)" -ForegroundColor White
Write-Host "  - GOOGLE_MERCHANT_ID (optional)" -ForegroundColor White
Write-Host ""

Write-Host "✅ All done! Scout bot is now running automatically." -ForegroundColor Green
