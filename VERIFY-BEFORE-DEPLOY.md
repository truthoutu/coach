# ✅ VERIFY BEFORE DEPLOY - Complete Checklist

**DO NOT deploy to Fly.io until these tests pass locally on Windows.**

---

## 🎯 Why Verify Locally First?

As you correctly pointed out:
- Deploying unproven code to a 1GB box means **every failure has two possible causes**
- Local Windows box has Playwright-capable resources already
- Can see logs and debug in real-time
- No deploy/redeploy cycle wasting time

---

## 📋 Step 1: Verify Public Endpoints

### A. Start Your Next.js App Locally

```powershell
cd e:\coach-main\coach-main
npm run dev
```

Wait for "Ready" message, then keep this terminal open.

### B. Run Verification Script

Open a NEW PowerShell window:

```powershell
cd e:\coach-main\coach-main
.\verify-bots.ps1
```

### C. Expected Results

✅ **ALL should return 200 without authentication:**
- `GET /api/products` → 200 (JSON array)
- `GET /api/feed/google.xml` → 200 (XML with RSS structure)
- `GET /llms.txt` → 200 (plain text)
- `GET /sitemap.xml` → 200 (XML)

❌ **If you get 401/403 on the feed:**
- Google Merchant Center **cannot ingest** the feed
- Bot 5 (Merchant) becomes decoration
- Fix: Check `src/proxy.ts` matcher - feed routes must NOT be in matcher array

### D. Manual Verification

```powershell
# Test feed endpoint
curl -i http://localhost:3000/api/feed/google.xml

# Should see:
# HTTP/1.1 200 OK
# Content-Type: application/xml
# <?xml version="1.0"...
```

If you get 401, the middleware is blocking it. **STOP and fix before proceeding.**

---

## 📋 Step 2: Verify Database Schema

### A. Check Tables Exist

```powershell
cd e:\coach-main\coach-main
npx prisma studio
```

Browser opens at `http://localhost:5555`

✅ **Verify these tables exist:**
- `ScrapeQueue` (for Bot 3 → Bot 4 pipeline)
- `AgentRun` (logs all bot executions)
- `LandingPage` (for Bot 1 pSEO pages)
- `PriceSnapshot` (tracks price history)
- `PriceWatch` (customer price alerts)
- `CartLead` (cart abandonment recovery)

❌ **If tables missing:**

```powershell
npx prisma migrate dev --name add_bot_tables
```

### B. Verify Product Schema Has Bot Fields

In Prisma Studio, click **Product** table, check these columns exist:
- `brand` (string, default "Coach")
- `sourceUrl` (string, nullable)
- `sourceHash` (string, nullable, unique) ← **Critical for deduplication**
- `gtin` (string, nullable)
- `agentId` (string, nullable)
- `lastSyncedAt` (datetime, nullable)

❌ **If missing, schema is out of date:**

```powershell
# Backup first!
npx prisma db pull  # Pull current schema
# Then manually add missing fields to schema.prisma
npx prisma migrate dev --name update_product_for_bots
```

---

## 📋 Step 3: Test Bot Pipeline Locally

### A. Setup Workers Environment

```powershell
cd e:\coach-main\coach-main\workers

# Copy example env
copy .env.example .env

# Edit .env with your actual values:
# - DATABASE_URL (same as main app)
# - AGENT_API_KEY (generate 64 hex chars)
# - CLOUDINARY_API_KEY & SECRET
# - LLM_API_KEY (Venice.ai or similar)
```

### B. Run Test Script

```powershell
.\test-local.ps1
```

This script will:
1. ✅ Check Node.js installed
2. ✅ Verify .env exists
3. ✅ Install Playwright chromium
4. ✅ Kill stray node processes
5. ✅ Regenerate Prisma client
6. ✅ Build TypeScript → `dist/`
7. ✅ Set safe test limits (30 products, concurrency 1)
8. ⚠️ **Ask if you want to run Scout** (say YES)
9. ⚠️ **Ask if you want to run Writer** (say YES)

### C. Expected Timeline

| Bot | Duration | What It Does |
|-----|----------|--------------|
| **Scout** | 2-5 min | Crawls coach.com sitemaps, extracts 30 product URLs |
| **Writer** | 5-10 min | Scrapes 30 products, rehosts images, creates DRAFT |

### D. Watch for Errors

**Scout common issues:**
- ❌ Timeout on coach.com → Increase `SCRAPE_DELAY_MS`
- ❌ 403 Forbidden → Need proxy or better UA rotation
- ❌ Database connection failed → Check `DATABASE_URL`

**Writer common issues:**
- ❌ Playwright browser not found → Run `npx playwright install chromium`
- ❌ Cloudinary 401 → Check `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`
- ❌ LLM timeout → Check `LLM_API_KEY` or disable AI rewriting
- ❌ Image download fails → Some coach.com images are behind auth

---

## 📋 Step 4: Verify Results in Database

### A. Open Prisma Studio

```powershell
npx prisma studio
```

### B. Check ScrapeQueue Table

```
✅ Should see 30 rows
✅ Status should be "DONE" (or some "PENDING" if Writer didn't finish)
✅ sourceUrl should be coach.com product URLs
```

### C. Check Product Table

```
✅ Should see NEW products with status="DRAFT"
✅ sourceUrl should match ScrapeQueue entries
✅ sourceHash should be populated (SHA256 dedupe key)
✅ images[] array should have Cloudinary URLs (not coach.com hotlinks)
✅ sku should be populated (Coach style number like "C8280")
```

**Example DRAFT product:**
```json
{
  "name": "Tabby Shoulder Bag 26",
  "slug": "tabby-shoulder-bag-26-black",
  "price": 450.00,
  "currency": "USD",
  "status": "DRAFT",
  "brand": "Coach",
  "sku": "C8280",
  "sourceUrl": "https://www.coach.com/products/tabby-shoulder-bag-26/C8280.html",
  "sourceHash": "a3f2e1...",
  "images": [
    "https://res.cloudinary.com/ol5yhqvr/image/upload/...",
    "https://res.cloudinary.com/ol5yhqvr/image/upload/..."
  ],
  "agentId": "writer",
  "lastSyncedAt": "2026-12-05T10:30:00Z"
}
```

### D. Check AgentRun Table

```
✅ Should see 2 rows: one for "scout", one for "writer"
✅ Both should have finishedAt timestamp
✅ created/updated/skipped/errors counters should match expectations
```

### E. Flip Products to LIVE

In Prisma Studio:
1. Click **Product** table
2. Find DRAFT products created by writer
3. Click on a product
4. Change `status` from "DRAFT" to "LIVE" (or "ACTIVE" - both work)
5. Save
6. Repeat for 2-3 products

---

## 📋 Step 5: Verify Feed Has Products

### A. Restart Next.js Dev Server

```powershell
# Stop current dev server (Ctrl+C)
cd e:\coach-main\coach-main
npm run dev
```

### B. Check Feed

```powershell
curl http://localhost:3000/api/feed/google.xml
```

✅ **Should see:**
```xml
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
  <title>World Coach</title>
  <item>
    <g:id>C8280</g:id>
    <g:title>Tabby Shoulder Bag 26</g:title>
    <g:price>450.00 USD</g:price>
    <g:image_link>https://res.cloudinary.com/...</g:image_link>
    ...
  </item>
</channel>
</rss>
```

❌ **If feed is empty:**
- Products might still be DRAFT (flip to LIVE)
- Feed caches for 30 minutes (set `revalidate = 0` temporarily)
- Database query might be filtering wrong status

---

## 📋 Step 6: Test Other Bots (Optional)

### A. Bot 1 (pSEO - Landing Pages)

```powershell
cd e:\coach-main\coach-main\workers
npm run pseo
```

**Expected:**
- Generates landing pages in `LandingPage` table
- Pages like `/c/coach-bags-black`, `/c/coach-bags-under-200`
- Check in Prisma Studio

### B. Bot 2 (Indexer)

```powershell
npm run indexer
```

**Expected:**
- Pings IndexNow with new URLs
- If `GOOGLE_INDEXING_ENABLED=1`, submits to Google Indexing API
- Check AgentRun table for logs

### C. Bot 5 (Merchant)

```powershell
npm run merchant
```

**Expected:**
- Syncs products to Google Merchant Center
- Requires `GOOGLE_SERVICE_ACCOUNT_JSON` and `GOOGLE_MERCHANT_ID`
- Check AgentRun table for errors

### D. Bot 6 (Closer)

```powershell
npm run closer
```

**Expected:**
- Checks for cart abandonment leads
- Sends recovery emails (if `RESEND_API_KEY` set)
- Check AgentRun table for logs

---

## 📋 Step 7: Test Full Scheduler

**Only after all individual bots work:**

```powershell
cd e:\coach-main\coach-main\workers
npm start
```

This runs ALL 6 bots on their schedules:
- Scout: every 20 minutes
- Writer: every 5 minutes
- pSEO: daily at 3:15 AM
- Indexer: every hour at :40
- Merchant: every 6 hours
- Closer: every hour at :10

**Let it run for 30 minutes**, then check:
- AgentRun table should have multiple entries
- ScrapeQueue should be filling up
- Products should be getting created
- No error logs in console

**To stop:**
```powershell
Ctrl+C
```

---

## 🚨 STOP CONDITIONS - Do NOT Deploy If:

❌ `/api/feed/google.xml` returns 401/403  
❌ Scout fails to crawl coach.com  
❌ Writer fails to create products  
❌ Images are still hotlinked (not on Cloudinary)  
❌ Products missing `sourceHash` (dedupe will fail)  
❌ Database tables missing  
❌ Feed is empty after flipping products to LIVE  

**Fix all issues locally FIRST, then deploy.**

---

## ✅ ALL TESTS PASS - Ready for Fly.io

If everything above works:
1. ✅ Public endpoints return 200
2. ✅ Database schema has all bot tables
3. ✅ Scout creates ScrapeQueue entries
4. ✅ Writer creates DRAFT products with Cloudinary images
5. ✅ Feed shows products in XML
6. ✅ Other bots run without errors

**You're ready to deploy!**

---

## 🚀 Fly.io Deployment Steps

### 1. Install Fly CLI

```powershell
# Windows
powershell -Command "iwr https://fly.io/install.ps1 -useb | iex"
```

### 2. Login

```powershell
fly auth login
```

### 3. Launch (Don't Deploy Yet)

```powershell
cd e:\coach-main\coach-main\workers
fly launch --no-deploy
```

Choose:
- App name: `coach-workers` (or your preference)
- Region: Closest to your Neon database (e.g., `iad` for US-East)
- Postgres: **NO** (you're using external Neon)
- Redis: **NO**

### 4. Set Secrets

```powershell
fly secrets set `
  DATABASE_URL="your_neon_url" `
  AGENT_API_KEY="your_64_char_key" `
  CLOUDINARY_API_KEY="your_key" `
  CLOUDINARY_API_SECRET="your_secret" `
  LLM_API_KEY="your_key" `
  RESEND_API_KEY="your_key" `
  --app coach-workers
```

**Optional (if using):**
```powershell
fly secrets set `
  GOOGLE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}' `
  GOOGLE_MERCHANT_ID="your_merchant_id" `
  INDEXNOW_KEY="your_key" `
  --app coach-workers
```

### 5. Deploy

```powershell
fly deploy
```

**First deploy takes 5-10 minutes** (builds Playwright image).

### 6. Check Logs

```powershell
fly logs
```

✅ **Should see:**
```
coach workers up — 6 crons armed
BOT_KILL_SWITCH=0 — ready
```

### 7. Scale Memory (Critical!)

```powershell
fly scale memory 1024 --app coach-workers
```

Playwright needs 1GB RAM minimum.

### 8. Verify Machine Stays Running

```powershell
fly machines list
```

✅ Machine should show `state: started`  
❌ If `state: stopped` after 5 minutes, crons are dead

**To keep alive, add a simple health endpoint** (optional):

Add to `workers/index.ts`:
```typescript
import http from "http";

// Simple health server
http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200);
    res.end("OK");
  }
}).listen(8080);
```

---

## 📊 Monitoring After Deploy

### Check Logs Every Hour (First Day)

```powershell
fly logs --app coach-workers
```

Look for:
- ✅ Cron triggers firing
- ✅ AgentRun entries being created
- ✅ Products being scraped
- ❌ Errors or failures

### Check Database

Open Prisma Studio locally:
```powershell
npx prisma studio
```

Watch:
- `AgentRun` table filling up
- `ScrapeQueue` entries cycling (PENDING → RUNNING → DONE)
- `Product` table growing with DRAFT products

### Check Feed

```powershell
curl https://www.worldcoach.online/api/feed/google.xml
```

Should see new products appearing (after you flip DRAFT → LIVE).

---

## 🐛 Troubleshooting

### "Machine keeps stopping"

```powershell
# Add health endpoint (see above)
# Or set min machines to 1
fly scale count 1 --app coach-workers
```

### "Playwright browser not found"

SSH into machine and install:
```powershell
fly ssh console --app coach-workers
cd /app
npx playwright install chromium
exit
```

### "Database connection failed"

Check if Neon IP is whitelisted:
```powershell
fly ips list --app coach-workers
```

Add Fly.io IPs to Neon whitelist.

### "Cloudinary 401"

Secrets might not be set correctly:
```powershell
fly secrets list --app coach-workers
```

Re-set if missing:
```powershell
fly secrets set CLOUDINARY_API_KEY="..." CLOUDINARY_API_SECRET="..." --app coach-workers
```

### "Bot runs but creates nothing"

Check `BOT_KILL_SWITCH`:
```powershell
fly secrets list --app coach-workers
```

Should NOT be set to "1". If it is:
```powershell
fly secrets unset BOT_KILL_SWITCH --app coach-workers
```

---

## ✅ Final Checklist

Before marking as "complete":

- [ ] All 6 bots tested locally and working
- [ ] Feed returns 200 without auth
- [ ] Products appear in feed after LIVE status
- [ ] Deployed to Fly.io successfully
- [ ] Fly.io machine stays running (not stopping)
- [ ] AgentRun table shows bot activity
- [ ] ScrapeQueue cycling correctly
- [ ] Products being created as DRAFT
- [ ] Cloudinary images working
- [ ] No errors in Fly.io logs for 24 hours

**Then and only then**: Consider system stable and production-ready.

---

## 📝 Notes

- **Hetzner VPS**: If Fly.io doesn't work, deploy to Hetzner ($5/month) instead
- **Cost**: Fly.io free tier covers 3 VMs, you only need 1
- **Bandwidth**: Scraping uses ~5-10GB/month, well under 160GB limit
- **Database**: Keep using Neon (external), don't use Fly Postgres
- **Kill Switch**: Set `BOT_KILL_SWITCH=1` to emergency-stop all bots

---

**Good luck! Test thoroughly locally before deploying. 🚀**
