# Local Worker Testing Script
# Tests bots on Windows before deploying to Fly.io

Write-Host "=== LOCAL BOT TESTING ===" -ForegroundColor Cyan
Write-Host ""

# Check prerequisites
Write-Host "Step 1: Checking Prerequisites" -ForegroundColor Green
Write-Host "------------------------------" -ForegroundColor Green

# Check Node.js
try {
    $nodeVersion = node --version
    Write-Host "  ✓ Node.js: $nodeVersion" -ForegroundColor Green
}
catch {
    Write-Host "  ✗ Node.js not found" -ForegroundColor Red
    Write-Host "    Install from: https://nodejs.org/" -ForegroundColor Yellow
    exit 1
}

# Check if .env exists
if (Test-Path ".env") {
    Write-Host "  ✓ .env file exists" -ForegroundColor Green
}
else {
    Write-Host "  ✗ .env file not found" -ForegroundColor Red
    Write-Host "    Copy .env.example to .env and fill in values" -ForegroundColor Yellow
    exit 1
}

# Check if node_modules exists
if (Test-Path "node_modules") {
    Write-Host "  ✓ node_modules exists" -ForegroundColor Green
}
else {
    Write-Host "  ⚠ node_modules not found, running npm install..." -ForegroundColor Yellow
    npm install
}

Write-Host ""

# Step 2: Install Playwright
Write-Host "Step 2: Installing Playwright Chromium" -ForegroundColor Green
Write-Host "--------------------------------------" -ForegroundColor Green

try {
    Write-Host "  Installing chromium browser..." -ForegroundColor Gray
    npx playwright install chromium
    Write-Host "  ✓ Playwright chromium installed" -ForegroundColor Green
}
catch {
    Write-Host "  ✗ Failed to install Playwright" -ForegroundColor Red
    exit 1
}

Write-Host ""

# Step 3: Kill stray node processes
Write-Host "Step 3: Cleaning Up Stray Processes" -ForegroundColor Green
Write-Host "------------------------------------" -ForegroundColor Green

try {
    $nodeProcesses = Get-Process -Name "node" -ErrorAction SilentlyContinue
    if ($nodeProcesses) {
        Write-Host "  Found $($nodeProcesses.Count) node process(es)" -ForegroundColor Yellow
        Write-Host "  Kill them? (y/n): " -NoNewline -ForegroundColor Yellow
        $response = Read-Host
        if ($response -eq "y") {
            Stop-Process -Name "node" -Force -ErrorAction SilentlyContinue
            Write-Host "  ✓ Killed stray node processes" -ForegroundColor Green
        }
    }
    else {
        Write-Host "  ✓ No stray node processes" -ForegroundColor Green
    }
}
catch {
    Write-Host "  ⚠ Could not check for node processes" -ForegroundColor Yellow
}

Write-Host ""

# Step 4: Regenerate Prisma Client
Write-Host "Step 4: Regenerating Prisma Client" -ForegroundColor Green
Write-Host "-----------------------------------" -ForegroundColor Green

try {
    Write-Host "  Running prisma generate..." -ForegroundColor Gray
    npx prisma generate
    Write-Host "  ✓ Prisma client generated" -ForegroundColor Green
}
catch {
    Write-Host "  ✗ Failed to generate Prisma client" -ForegroundColor Red
    exit 1
}

Write-Host ""

# Step 5: Build TypeScript
Write-Host "Step 5: Building TypeScript" -ForegroundColor Green
Write-Host "---------------------------" -ForegroundColor Green

try {
    Write-Host "  Running npm run build..." -ForegroundColor Gray
    npm run build
    Write-Host "  ✓ TypeScript compiled to dist/" -ForegroundColor Green
}
catch {
    Write-Host "  ✗ Build failed" -ForegroundColor Red
    exit 1
}

Write-Host ""

# Step 6: Set test limits
Write-Host "Step 6: Setting Test Limits" -ForegroundColor Green
Write-Host "---------------------------" -ForegroundColor Green
Write-Host "  Setting environment variables for safe testing:" -ForegroundColor Gray
Write-Host "    SCRAPE_MAX_PER_RUN=30" -ForegroundColor Gray
Write-Host "    SCRAPE_CONCURRENCY=1" -ForegroundColor Gray

$env:SCRAPE_MAX_PER_RUN = "30"
$env:SCRAPE_CONCURRENCY = "1"

Write-Host "  ✓ Test limits set" -ForegroundColor Green
Write-Host ""

# Step 7: Test Scout
Write-Host "Step 7: Testing Bot 3 (Scout)" -ForegroundColor Green
Write-Host "------------------------------" -ForegroundColor Green
Write-Host "  This will:" -ForegroundColor Gray
Write-Host "    - Crawl coach.com sitemaps" -ForegroundColor Gray
Write-Host "    - Find product URLs" -ForegroundColor Gray
Write-Host "    - Add up to 30 URLs to ScrapeQueue" -ForegroundColor Gray
Write-Host "    - Take 2-5 minutes" -ForegroundColor Gray
Write-Host ""
Write-Host "  Run Scout now? (y/n): " -NoNewline -ForegroundColor Yellow
$runScout = Read-Host

if ($runScout -eq "y") {
    Write-Host "  Running scout..." -ForegroundColor Cyan
    npm run scout
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  ✓ Scout completed successfully" -ForegroundColor Green
    }
    else {
        Write-Host "  ✗ Scout failed with exit code $LASTEXITCODE" -ForegroundColor Red
        Write-Host "    Check logs above for errors" -ForegroundColor Yellow
    }
}
else {
    Write-Host "  ⊘ Scout skipped" -ForegroundColor Yellow
}

Write-Host ""

# Step 8: Test Writer
Write-Host "Step 8: Testing Bot 4 (Writer)" -ForegroundColor Green
Write-Host "-------------------------------" -ForegroundColor Green
Write-Host "  This will:" -ForegroundColor Gray
Write-Host "    - Process URLs from ScrapeQueue" -ForegroundColor Gray
Write-Host "    - Scrape product details with Playwright" -ForegroundColor Gray
Write-Host "    - Rehost images to Cloudinary" -ForegroundColor Gray
Write-Host "    - Rewrite descriptions with AI (if LLM configured)" -ForegroundColor Gray
Write-Host "    - Create DRAFT products" -ForegroundColor Gray
Write-Host "    - Take 5-10 minutes for 30 products" -ForegroundColor Gray
Write-Host ""
Write-Host "  Run Writer now? (y/n): " -NoNewline -ForegroundColor Yellow
$runWriter = Read-Host

if ($runWriter -eq "y") {
    Write-Host "  Running writer..." -ForegroundColor Cyan
    npm run writer
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  ✓ Writer completed successfully" -ForegroundColor Green
    }
    else {
        Write-Host "  ✗ Writer failed with exit code $LASTEXITCODE" -ForegroundColor Red
        Write-Host "    Check logs above for errors" -ForegroundColor Yellow
    }
}
else {
    Write-Host "  ⊘ Writer skipped" -ForegroundColor Yellow
}

Write-Host ""

# Step 9: Check Results
Write-Host "Step 9: Checking Results" -ForegroundColor Green
Write-Host "------------------------" -ForegroundColor Green

Write-Host "  Check your database:" -ForegroundColor Yellow
Write-Host "    1. ScrapeQueue table - should have entries with status=DONE" -ForegroundColor White
Write-Host "    2. Product table - should have new DRAFT products" -ForegroundColor White
Write-Host "    3. AgentRun table - should have scout and writer runs logged" -ForegroundColor White
Write-Host ""
Write-Host "  To view in database:" -ForegroundColor Yellow
Write-Host "    npx prisma studio" -ForegroundColor White
Write-Host ""

# Summary
Write-Host "=== LOCAL TEST COMPLETE ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "If both bots ran successfully:" -ForegroundColor Green
Write-Host "  ✓ Scout can crawl coach.com" -ForegroundColor White
Write-Host "  ✓ Writer can scrape product details" -ForegroundColor White
Write-Host "  ✓ Cloudinary image hosting works" -ForegroundColor White
Write-Host "  ✓ Database writes work" -ForegroundColor White
Write-Host "  ✓ System is ready for deployment" -ForegroundColor White
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "  1. Review DRAFT products in database" -ForegroundColor White
Write-Host "  2. Flip some to LIVE/ACTIVE status" -ForegroundColor White
Write-Host "  3. Test /api/feed/google.xml shows products" -ForegroundColor White
Write-Host "  4. Deploy to Fly.io with confidence" -ForegroundColor White
Write-Host ""
Write-Host "To test other bots:" -ForegroundColor Yellow
Write-Host "  npm run pseo      # Generate landing pages" -ForegroundColor White
Write-Host "  npm run indexer   # Test IndexNow" -ForegroundColor White
Write-Host "  npm run merchant  # Test Google Merchant Center feed" -ForegroundColor White
Write-Host "  npm run closer    # Test email recovery" -ForegroundColor White
