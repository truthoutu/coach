# Bot System Verification Script
# Run this BEFORE deploying to Fly.io

Write-Host "=== COACH BOT SYSTEM VERIFICATION ===" -ForegroundColor Cyan
Write-Host ""

$baseUrl = "http://localhost:3000"
$prodUrl = "https://www.worldcoach.online"

# Check if running locally
$testUrl = $baseUrl
Write-Host "Testing against: $testUrl" -ForegroundColor Yellow
Write-Host "(Change to production URL if testing deployed app)" -ForegroundColor Gray
Write-Host ""

# Test 1: Public Endpoints (no auth required)
Write-Host "Test 1: Public Endpoints" -ForegroundColor Green
Write-Host "------------------------" -ForegroundColor Green

$endpoints = @(
    "/api/products",
    "/api/feed/google.xml",
    "/llms.txt",
    "/sitemap.xml"
)

foreach ($endpoint in $endpoints) {
    try {
        $response = Invoke-WebRequest -Uri "$testUrl$endpoint" -Method GET -UseBasicParsing
        $status = $response.StatusCode
        $color = if ($status -eq 200) { "Green" } else { "Red" }
        Write-Host "  $endpoint : $status" -ForegroundColor $color
        
        # Check content type
        $contentType = $response.Headers['Content-Type']
        Write-Host "    Content-Type: $contentType" -ForegroundColor Gray
    }
    catch {
        Write-Host "  $endpoint : FAILED - $($_.Exception.Message)" -ForegroundColor Red
    }
}

Write-Host ""

# Test 2: Google Feed XML Structure
Write-Host "Test 2: Google Feed XML Structure" -ForegroundColor Green
Write-Host "---------------------------------" -ForegroundColor Green

try {
    $feed = Invoke-WebRequest -Uri "$testUrl/api/feed/google.xml" -UseBasicParsing
    $xml = [xml]$feed.Content
    
    if ($xml.rss.channel) {
        Write-Host "  ✓ Valid RSS structure" -ForegroundColor Green
        $itemCount = if ($xml.rss.channel.item) { 
            if ($xml.rss.channel.item.Count) { $xml.rss.channel.item.Count } else { 1 }
        } else { 0 }
        Write-Host "  Products in feed: $itemCount" -ForegroundColor Cyan
        
        if ($itemCount -gt 0) {
            $firstItem = if ($xml.rss.channel.item.Count) { $xml.rss.channel.item[0] } else { $xml.rss.channel.item }
            Write-Host "  Sample product:" -ForegroundColor Gray
            Write-Host "    - ID: $($firstItem.id.'#text')" -ForegroundColor Gray
            Write-Host "    - Title: $($firstItem.title.'#text')" -ForegroundColor Gray
            Write-Host "    - Price: $($firstItem.price.'#text')" -ForegroundColor Gray
        }
    }
    else {
        Write-Host "  ✗ Invalid RSS structure" -ForegroundColor Red
    }
}
catch {
    Write-Host "  ✗ Failed to parse feed: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host ""

# Test 3: Database Tables (requires Prisma)
Write-Host "Test 3: Database Bot Tables" -ForegroundColor Green
Write-Host "---------------------------" -ForegroundColor Green

$tables = @(
    "ScrapeQueue",
    "AgentRun",
    "LandingPage",
    "PriceWatch",
    "CartLead",
    "PriceSnapshot"
)

Write-Host "  Checking Prisma schema..." -ForegroundColor Gray

$schemaPath = ".\prisma\schema.prisma"
if (Test-Path $schemaPath) {
    $schema = Get-Content $schemaPath -Raw
    
    foreach ($table in $tables) {
        if ($schema -match "model $table") {
            Write-Host "  ✓ $table model exists" -ForegroundColor Green
        }
        else {
            Write-Host "  ✗ $table model MISSING" -ForegroundColor Red
        }
    }
}
else {
    Write-Host "  ✗ Prisma schema not found at $schemaPath" -ForegroundColor Red
}

Write-Host ""

# Test 4: Worker Files
Write-Host "Test 4: Worker Bot Files" -ForegroundColor Green
Write-Host "------------------------" -ForegroundColor Green

$workerPath = ".\workers"
$bots = @(
    "scout.ts",
    "writer.ts",
    "pseo.ts",
    "indexer.ts",
    "merchant.ts",
    "closer.ts"
)

if (Test-Path $workerPath) {
    foreach ($bot in $bots) {
        $botPath = Join-Path $workerPath "bots\$bot"
        if (Test-Path $botPath) {
            Write-Host "  ✓ $bot exists" -ForegroundColor Green
        }
        else {
            Write-Host "  ✗ $bot MISSING" -ForegroundColor Red
        }
    }
    
    # Check if compiled
    $distPath = Join-Path $workerPath "dist"
    if (Test-Path $distPath) {
        Write-Host "  ✓ dist/ folder exists (compiled)" -ForegroundColor Green
    }
    else {
        Write-Host "  ✗ dist/ folder MISSING (not compiled)" -ForegroundColor Red
        Write-Host "    Run: cd workers && npm run build" -ForegroundColor Yellow
    }
}
else {
    Write-Host "  ✗ Workers directory not found at $workerPath" -ForegroundColor Red
}

Write-Host ""

# Test 5: Environment Variables
Write-Host "Test 5: Required Environment Variables" -ForegroundColor Green
Write-Host "--------------------------------------" -ForegroundColor Green

$workerEnvPath = ".\workers\.env"
$requiredVars = @(
    "DATABASE_URL",
    "AGENT_API_KEY",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET"
)

if (Test-Path $workerEnvPath) {
    $env = Get-Content $workerEnvPath -Raw
    
    foreach ($var in $requiredVars) {
        if ($env -match "$var=.+") {
            Write-Host "  ✓ $var is set" -ForegroundColor Green
        }
        else {
            Write-Host "  ✗ $var is MISSING or empty" -ForegroundColor Red
        }
    }
}
else {
    Write-Host "  ✗ workers\.env not found" -ForegroundColor Red
    Write-Host "    Copy workers\.env.example to workers\.env and fill in values" -ForegroundColor Yellow
}

Write-Host ""

# Test 6: Order Payment Methods (verify database query)
Write-Host "Test 6: Database Connection" -ForegroundColor Green
Write-Host "---------------------------" -ForegroundColor Green

Write-Host "  Testing with Prisma CLI..." -ForegroundColor Gray
try {
    Push-Location -Path "."
    $dbTest = npx prisma db execute --stdin --schema=".\prisma\schema.prisma" <<< "SELECT 1 as test" 2>&1
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  ✓ Database connection successful" -ForegroundColor Green
    }
    else {
        Write-Host "  ✗ Database connection failed" -ForegroundColor Red
    }
    Pop-Location
}
catch {
    Write-Host "  ⚠ Could not test database connection" -ForegroundColor Yellow
    Write-Host "    Prisma CLI may not be available" -ForegroundColor Gray
}

Write-Host ""

# Summary
Write-Host "=== VERIFICATION COMPLETE ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next Steps:" -ForegroundColor Yellow
Write-Host "1. If public endpoints returned 401/403, check middleware config" -ForegroundColor White
Write-Host "2. If feed has 0 products, seed database or run scout+writer locally" -ForegroundColor White
Write-Host "3. If bot tables missing, run: npx prisma migrate dev" -ForegroundColor White
Write-Host "4. If workers not compiled, run: cd workers && npm run build" -ForegroundColor White
Write-Host "5. If .env missing, copy .env.example and fill in values" -ForegroundColor White
Write-Host ""
Write-Host "To test bots locally:" -ForegroundColor Yellow
Write-Host "  cd workers" -ForegroundColor White
Write-Host "  npx playwright install chromium" -ForegroundColor White
Write-Host "  npm run scout" -ForegroundColor White
Write-Host "  npm run writer" -ForegroundColor White
