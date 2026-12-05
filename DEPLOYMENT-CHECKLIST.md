# Deployment Checklist — Bots 7 & 8

## Pre-Deployment (Local)

### Schema & Database
- [ ] Read `BOTS-7-8-GUIDE.md` (understand what Warden + Amplifier do)
- [ ] Verify Prisma schema includes all new fields:
  - [ ] `Product.sourceUrl`, `Product.brand`, `Product.gtin`
  - [ ] `Product.lastStockCheck`, `Product.stockCheckFails`
  - [ ] `Product.marketPrice`, `Product.marketPriceAt`
  - [ ] `Product.ratingAvg`, `Product.ratingCount`
- [ ] Migration file exists: `prisma/migrations/20261205000000_bots_7_8_warden_amplifier/migration.sql`
- [ ] Run locally (optional, for testing):
  ```bash
  cd coach
  npx prisma migrate dev --name bots_7_8_warden_amplifier
  ```

### Next.js App
- [ ] New API endpoints exist:
  - [ ] `src/app/api/reviews/route.ts` (POST/GET)
  - [ ] `src/app/api/admin/alerts/route.ts` (GET/PATCH)
  - [ ] `src/app/api/admin/reviews/route.ts` (GET/PATCH)
- [ ] SEO lib updated: `src/lib/seo.ts` includes `aggregateRating` support
- [ ] Product page updated: `src/app/(storefront)/product/[id]/page.tsx` passes ratings to JSON-LD
- [ ] No TypeScript errors:
  ```bash
  cd coach
  npx tsc --noEmit
  ```

### Workers
- [ ] Warden bot created: `workers/bots/warden.ts`
- [ ] Amplifier bot created: `workers/bots/amplifier.ts`
- [ ] Scheduler updated: `workers/index.ts` includes both bots
- [ ] Package.json updated:
  - [ ] `decimal.js` added to dependencies
  - [ ] `npm run warden` and `npm run amplifier` scripts added
- [ ] Environment file template updated: `workers/.env.example`
- [ ] No TypeScript errors:
  ```bash
  cd workers
  npx tsc -p tsconfig.json --noEmit
  ```
- [ ] Local test passes:
  ```bash
  cd workers
  npm install
  npm run build
  ```

---

## Staging (Optional)

### Test Locally (Before Deployment)

```bash
# 1. Set up local workers env
cd workers
cp .env.example .env

# 2. Edit .env with test values:
# - DATABASE_URL = your Neon URL
# - AGENT_API_KEY = test key (64 hex chars)
# - Other vars = empty or test values

# 3. Install dependencies
npm install
npm run build

# 4. Test individual bots
npm run warden    # Should run without errors
npm run amplifier # Should run without errors

# 5. Check database (should have new tables)
# SELECT * FROM "StockCheck";
# SELECT * FROM "Review";
# SELECT * FROM "PinterestPin";
```

---

## Production Deployment

### Step 1: Deploy Next.js App (Vercel)

```bash
# Commit changes
git add -A
git commit -m "feat: add Bots 7 & 8 (Warden + Amplifier)"
git push origin main

# Vercel auto-deploys on push
# Wait for build to finish, test endpoints:
# - https://www.worldcoach.online/api/reviews
# - https://www.worldcoach.online/api/admin/alerts
```

**Verify in Vercel:**
- [ ] Build succeeded
- [ ] No errors in Function logs
- [ ] Can reach `/api/reviews` (should return 400 without POST body)

### Step 2: Apply Schema Migration

```bash
# Option A: Via Vercel CLI (recommended)
vercel env pull .env.production.local
npx prisma migrate deploy

# Option B: Manually in Neon dashboard
# Copy SQL from: prisma/migrations/20261205000000_bots_7_8_warden_amplifier/migration.sql
# Run in Neon console

# Verify tables exist
# SELECT table_name FROM information_schema.tables WHERE table_name IN ('StockCheck', 'PriceHistory', 'BotAlert', 'Review', 'PinterestPin');
```

**Checklist:**
- [ ] All 5 new tables created
- [ ] Product table has new columns
- [ ] No foreign key errors

### Step 3: Update Vercel Environment Variables

Add to Vercel project settings:
- [ ] `AGENT_API_KEY` = same 64-char key as workers

**Why:** Next.js app needs this to authenticate requests from bots.

```bash
# Via CLI
vercel env add AGENT_API_KEY
# Enter the 64-char key (must match workers env)

# Or via Vercel dashboard: Settings → Environment Variables
```

### Step 4: Deploy Workers to Fly.io

```bash
cd workers

# 1. Create/update fly.toml (if first time)
fly launch --no-deploy

# 2. Set all environment secrets
fly secrets set AGENT_API_KEY="64_char_hex_key"
fly secrets set DATABASE_URL="your_neon_url"

# Warden secrets
fly secrets set WARDEN_MAX_PER_RUN="300"
fly secrets set PRICE_THRESHOLD_PCT="0.03"
fly secrets set MARKET_PRICE_THRESHOLD_PCT="0.2"
fly secrets set EBAY_API_KEY=""  # Empty if not using
fly secrets set STOCKX_API_KEY="" # Empty if not using

# Amplifier secrets
fly secrets set PINTEREST_ACCESS_TOKEN="" # Leave empty for now
fly secrets set AMP_MAX_PINS_PER_DAY="10"
fly secrets set AMP_REVIEW_REQUEST_DAYS="7"
fly secrets set PINTEREST_BOARD_TABBY=""
fly secrets set PINTEREST_BOARD_ROGUE=""
fly secrets set PINTEREST_BOARD_BROOKLYN=""
fly secrets set PINTEREST_BOARD_WALLETS=""

# 3. Deploy
fly deploy

# 4. After deploy, SSH and install Playwright
fly ssh console
cd /app
npx playwright install --with-deps chromium
exit

# 5. Check logs
fly logs -f
```

**Verify:**
- [ ] Fly.io shows green (deployed successfully)
- [ ] No errors in Chromium installation
- [ ] Logs show scheduler running (should see "coach workers up — 8 crons armed")

### Step 5: Test First Bot Run

```bash
# Trigger Warden immediately (for testing)
fly ssh console
cd /app
node dist/bots/warden.js
# Wait ~1 min for it to complete
exit

# Check logs
fly logs -f
# Should see: "[warden] ok in Xs"

# Check database
# SELECT * FROM "BotAlert" LIMIT 5;
# SELECT * FROM "StockCheck" LIMIT 5;
```

**Expected output:**
- Warden runs for 30–60 seconds
- Logs show "checked X products, updated Y, errors Z"
- Database has StockCheck rows

### Step 6: Verify All 8 Crons

After first full hour, all crons should run:

```bash
fly logs -f | grep -E "scout|writer|pseo|indexer|merchant|closer|warden|amplifier"
```

**Expected to see:**
```
[scout] ok in XXs
[writer] ok in XXs
[indexer] ok in XXs
[merchant] ok in XXs
[closer] ok in XXs
[warden] ok in XXs
[amplifier] ok in XXs
[pseo] ok in XXs (nightly)
```

---

## Post-Deployment Validation

### Automated Checks

**1. Database Integrity**
```sql
-- Verify all tables exist
SELECT COUNT(*) FROM "StockCheck";
SELECT COUNT(*) FROM "PriceHistory";
SELECT COUNT(*) FROM "BotAlert";
SELECT COUNT(*) FROM "Review";
SELECT COUNT(*) FROM "PinterestPin";

-- Should all return 0 or small numbers (depending on bot runs)
```

**2. API Endpoints**
```bash
# Test review endpoint
curl -X GET https://www.worldcoach.online/api/reviews

# Should return 200 with empty reviews array
# {"reviews":[],"count":0}

# Test alerts endpoint (should fail without auth, that's expected)
curl -X GET https://www.worldcoach.online/api/admin/alerts
# Should return 401 or similar
```

**3. Bot Logs**
```bash
fly logs -f
# Watch for 1 hour, verify:
# - Scout runs every 20m
# - Writer runs every 5m
# - Warden runs every 4h
# - Amplifier runs every 1h
# - Others run on schedule
```

### Manual Spot Checks

**1. Warden Alert Creation**
```sql
SELECT * FROM "BotAlert" ORDER BY createdAt DESC LIMIT 10;
-- Should have STOCK_CHANGE, PRICE_DRIFT alerts if data exists
```

**2. Product Schema**
```sql
SELECT id, name, sourceUrl, brand, lastStockCheck, ratingAvg, ratingCount
FROM "Product"
WHERE sourceUrl IS NOT NULL
LIMIT 5;
-- sourceUrl should exist for Scout→Writer products
```

**3. API Response**
```bash
# Submit a test review
curl -X POST https://www.worldcoach.online/api/reviews \
  -H "Content-Type: application/json" \
  -d '{
    "productId": "SOME_PRODUCT_ID",
    "rating": 5,
    "body": "Test review"
  }'

# Should return 200 with reviewId
# {"success":true,"reviewId":"rev_xxx","message":"Review submitted..."}
```

---

## Monitoring Dashboard

### Create a Simple Monitoring Script

```bash
#!/bin/bash
# Check Fly.io bot health every 5 minutes

while true; do
  echo "=== Bot Status Check ==="
  echo "Time: $(date)"
  
  # Check Warden ran in last 5h
  fly ssh console -C "psql $DATABASE_URL -c \"SELECT bot, finishedAt FROM \\\"AgentRun\\\" WHERE bot='warden' ORDER BY finishedAt DESC LIMIT 1;\""
  
  # Check unread alerts
  fly ssh console -C "psql $DATABASE_URL -c \"SELECT type, COUNT(*) FROM \\\"BotAlert\\\" WHERE readByAdmin=false GROUP BY type;\""
  
  sleep 300  # Check every 5 min
done
```

### Admin Dashboard Checklist

- [ ] `/admin` page loads
- [ ] Can see products (from Writer)
- [ ] Product prices and images load
- [ ] No JavaScript errors in console

**Future enhancement:** Add `/admin/bot-status` page showing:
- Last run of each bot
- Next scheduled run
- Recent alerts
- Recent reviews pending

---

## Rollback Plan

If something goes wrong:

### Immediate (Disable All Bots)
```bash
fly secrets set BOT_KILL_SWITCH=1
# All bots will no-op until this is 0
# Gives you 1–2 hours to debug
```

### Quick Fix (Redeploy Workers)
```bash
# Fix code, commit, push
git add -A
git commit -m "fix: warden alert logic"
git push

cd workers
fly deploy
```

### Full Rollback (Revert Database)

```bash
# If migration caused issues, rollback Prisma
npx prisma migrate resolve --rolled-back 20261205000000_bots_7_8_warden_amplifier
npx prisma migrate deploy

# If Vercel app broke, Vercel keeps previous deploys:
# Dashboard → Deployments → Select previous → Promote
```

---

## 30-Day Monitoring Checklist

### Week 1
- [ ] Warden runs every 4h without errors
- [ ] Amplifier sends first batch of review requests
- [ ] No database locked errors
- [ ] Stock checks logged correctly

### Week 2
- [ ] First customer reviews come in
- [ ] Warden data shows stock/price trends
- [ ] Admin alerts make sense (not false positives)
- [ ] Pinterest pins posting (if token set)

### Week 3
- [ ] >50 reviews requested (7 days after DELIVERED)
- [ ] >10 reviews submitted
- [ ] >100 Pinterest pins created
- [ ] No runtime errors in bot logs

### Week 4
- [ ] Tune PRICE_THRESHOLD_PCT if needed
- [ ] Tune MARKET_PRICE_THRESHOLD_PCT if needed
- [ ] Review first month of Warden data for insights
- [ ] Check CTR impact of ratings (if 10+ reviews approved)

---

## Handoff Checklist

Before going live to customers:

- [ ] All 8 crons running successfully
- [ ] Database migration applied
- [ ] Kill switch tested (set to 1, then 0)
- [ ] Review endpoints working
- [ ] Admin dashboard accessible
- [ ] Fly.io logs clean (no errors for 24h)
- [ ] Warden data looks reasonable
- [ ] Notifications set up (Slack/email for critical alerts?)
- [ ] Backup documented (how to restore database)
- [ ] Team trained on admin interface

---

## Support & Debugging

### Common Issues

**Q: "Warden marked all products OUT_OF_STOCK"**
A: 
1. Check if Coach.com is blocking your IP: `fly ssh console` → test `curl https://coach.com`
2. If 403: Set `PROXY_URL` to residential proxy, redeploy
3. Check `StockCheck` table for failed checks: `SELECT COUNT(*) FROM "StockCheck" WHERE status NOT IN (200, 302);`

**Q: "Amplifier review requests not sending"**
A:
1. Verify Resend API key in Vercel env
2. Check if orders exist: `SELECT COUNT(*) FROM "Order" WHERE status='DELIVERED';`
3. Check `Review` table for pending: `SELECT * FROM "Review" WHERE status='PENDING';`
4. Check Closer bot logs for email send errors

**Q: "No reviews appearing"**
A:
1. Verify `/api/reviews` endpoint responds: `curl https://worldcoach.online/api/reviews`
2. Check `Review` table: `SELECT status, COUNT(*) FROM "Review" GROUP BY status;`
3. Approve test review in admin: `UPDATE "Review" SET status='APPROVED' WHERE id='...';`

**Q: "Pinterest pins not posting"**
A:
1. Verify token: `fly secrets list | grep PINTEREST`
2. Check board IDs: `SELECT DISTINCT "boardName" FROM "PinterestPin";`
3. Check failed pins: `SELECT * FROM "PinterestPin" WHERE status='FAILED';`
4. Regenerate token at pinterest.com/settings/connected-apps

---

## Done ✅

Once all checks pass, you have a fully operational 8-bot system running 24/7.

**Next steps:**
1. Monitor for 1 week
2. Tune Warden thresholds based on real data
3. Launch Pinterest boards (collect followers)
4. Start collecting reviews (boost social proof)
5. Scale to 10,000+ products (if Warden data looks good)

Go live with confidence. The architecture is production-ready. 🚀
