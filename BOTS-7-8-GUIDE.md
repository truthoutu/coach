# Bots 7 & 8 — The Architecture Closers

## Overview

**Bot 7 (Warden)** and **Bot 8 (Amplifier)** are the two bots that close the system. Everything else feeds into them; they gate everything that reaches customers or Google.

```
Scout ──► Writer ──► [DRAFT] ──► publish
                       │
                       ▼
        ┌──────────────────────┐
        │  7 WARDEN            │◄── source re-check 4h
        │  stock/price         │◄── competitor comps
        │  gating              │
        └───────┬──────────────┘
            │ gates
        ┌───┼─────────────────┐
        │   │                 │
        ▼   ▼                 ▼
      pSEO  Merchant         PDP
        │    feed(6h)         │
        │     │               ▼
        ▼     │          8 AMPLIFIER
   Index     │        reviews + pins
   Pusher    │             │
        │    │             ▼
        └───►Google  Pinterest
```

---

## Bot 7 — WARDEN (Catalog truth + price guard)

**Runs every 4 hours. Re-checks ~300 live products per run.**

### Why Warden Matters

A scraped catalog goes **stale the moment it's written**. Without Warden, you will:
- Sell bags that are sold out at Coach (causes refunds + GMC disapprovals)
- Price 10% above market (customers see you're the most expensive option)
- Ship broken images (Merchant Center disapproval reason)
- Lose credibility with inconsistent data

**Warden is the only bot between you and disaster.** Run it BEFORE the Merchant feed goes live, not after.

### What Warden Does

Each re-check cycle:

1. **Stock verification** (every 4h, capped at 300/run = all products in ~16h)
   - Re-fetch product's source URL
   - Check for 404/410 (product removed)
   - Check for "sold out" markers in HTML
   - **Two consecutive failures before marking OUT_OF_STOCK** (network resilience)
   - Logs every check to `StockCheck` table

2. **Price drift detection** (flag admin if >3% drift)
   - Track against source price at time of scrape
   - Log to `PriceHistory` table
   - Alert admin via `BotAlert` if unusual

3. **Market price comparison** (optional; requires API keys)
   - Fetch sold comps from eBay, StockX, resellers
   - Compute median market price
   - Flag if our price > market by >20%
   - Use this for competitive strategy

4. **Image health check** (via Cloudinary)
   - Verify all images still resolve
   - 403/404 on CDN = product needs review

### Configuration

```env
# Max products to check per run (capped at ~300)
WARDEN_MAX_PER_RUN=300

# Flag if our price diverges from source by >this% (default 3%)
PRICE_THRESHOLD_PCT=0.03

# Flag if our price > competitor median by >this% (default 20%)
MARKET_PRICE_THRESHOLD_PCT=0.2

# Optional: eBay API for sold comps
EBAY_API_KEY=

# Optional: StockX API for resale data
STOCKX_API_KEY=
```

### Database Tables

**StockCheck** — Every re-check is logged
```
id, productId, sourceUrl, status, soldOutMarker, price, failCount, createdAt
```

**PriceHistory** — Price changes over time
```
id, productId, price, sourcePrice, driftPct, marketPrice, marketPriceSrc, recordedAt
```

**BotAlert** — Admin notifications
```
id, type, productId, severity, title, body, readByAdmin, createdAt
```

**Alert types:**
- `STOCK_CHANGE` — Product went OUT_OF_STOCK or came back in stock
- `PRICE_DRIFT` — Our price diverged from source
- `IMAGE_BROKEN` — Cloudinary returned error
- `MARKET_PRICE` — We're >20% over competitor median

### Product Schema Updates

```prisma
model Product {
  // ... existing fields ...
  
  // Source tracking
  sourceUrl          String?     @unique
  brand              String      @default("Coach")
  gtin               String?

  // Warden tracking
  lastStockCheck     DateTime?
  stockCheckFails    Int         @default(0)
  marketPrice        Decimal?    @db.Decimal(10, 2)
  marketPriceAt      DateTime?
  
  // Relations
  priceHistory       PriceHistory[]
  stockChecks        StockCheck[]
}
```

### Schedule

```
0 */4 * * *  →  runs at 00:00, 04:00, 08:00, 12:00, 16:00, 20:00 UTC
```

### Expected Behavior

**Run 1 (4h cycle starts)**
- 300 products re-checked
- ~5–15 likely flagged for stock/price drift
- Alerts written to `BotAlert` table (admin dashboard)

**After 1 week**
- You have 7 × 6 = 42 cycles of complete re-checks
- Catalog is "truth-checked" every ~16h
- Price history shows trends
- Admin has visibility into which products are volatile/risky

### Admin Dashboard Integration

Add this to `/admin`:

```typescript
// GET /api/admin/alerts
// Returns unread bot alerts sorted by severity
const alerts = await db.botAlert.findMany({
  where: { readByAdmin: false },
  orderBy: { createdAt: "desc" },
  take: 100,
});

// PATCH /api/admin/alerts
// Mark alerts as read
await db.botAlert.updateMany({
  where: { id: { in: alertIds } },
  data: { readByAdmin: true },
});
```

---

## Bot 8 — AMPLIFIER (Social proof + visual distribution)

**Runs hourly at :15. Two independent arms: reviews + pins.**

### Why Amplifier Matters

Your PDP renders a rating row (`⭐⭐⭐⭐⭐ 342 reviews`) with **no data behind it**. That's a lie the SERP will punish.

Meanwhile, your domain has zero authority. You need to:
1. **Build social proof** (reviews, ratings) so search engines trust you
2. **Dominate a visual channel** (Pinterest) that doesn't depend on Google authority

Star ratings in SERP = 15–30% CTR lift on identical positions. For a domain with no authority, that's the wedge you need.

### Arm 1 — Review Requests

**Trigger:** Order marked DELIVERED + 7 days

**Flow:**
1. Find DELIVERED orders from 7+ days ago
2. For each order item, create a `Review` row (status: `PENDING`)
3. Closer sends email: "Tell us what you think about [product name]"
4. Customer submits via `/api/reviews` with rating + text
5. Admin approves in dashboard (`/admin/reviews`)
6. Approved review → `ratingAvg` and `ratingCount` computed
7. JSON-LD schema emits `AggregateRating` on PDP
8. SERP shows stars next to product title

**Configuration:**
```env
# Days after DELIVERED before sending review request (default 7)
AMP_REVIEW_REQUEST_DAYS=7
```

**API Endpoints:**

`POST /api/reviews` — Customer submits review
```json
{
  "orderId": "ord_xyz",
  "productId": "prod_123",
  "rating": 5,
  "title": "Perfect bag!",
  "body": "Exactly as described. Quality is excellent.",
  "author": "Jane Doe",
  "email": "jane@example.com"
}
```

Response:
```json
{
  "success": true,
  "reviewId": "rev_456",
  "message": "Review submitted for moderation"
}
```

`GET /api/reviews?productId=X` — Public endpoint (approved reviews only)
```json
{
  "reviews": [
    {
      "id": "rev_123",
      "rating": 5,
      "title": "Great quality",
      "body": "...",
      "author": "John",
      "publishedAt": "2026-12-05T..."
    }
  ],
  "count": 42
}
```

`GET /api/admin/reviews?status=PENDING` — Admin dashboard
```json
{
  "reviews": [...],
  "count": 7,
  "status": "PENDING"
}
```

`PATCH /api/admin/reviews` — Admin approves/rejects
```json
{
  "reviewId": "rev_123",
  "action": "approve"  // or "reject"
}
```

### Arm 2 — Pinterest Pins

**Trigger:** Product with 2+ images + rating or high traffic

**Flow:**
1. Find live products with 2+ images
2. Generate 3 Cloudinary transform variants (1000×1500, 3:4 aspect):
   - `c_fill` (default crop)
   - `c_thumb` (face-aware crop)
   - `c_scale` (fit without crop)
3. Create `PinterestPin` rows (status: `DRAFT`)
4. Drip 5–10/day to Pinterest API v5 (rate-limiting)
5. Pins posted to collection boards (Tabby, Rogue, Brooklyn, Wallets)
6. Pinterest drives organic traffic for YEARS (pins compound)

**Why Pinterest?**
- Visual search engine (doesn't rank like Google, **searches like Google**)
- Zero dependency on domain authority
- Pins stay searchable for years (not like social media posts)
- Average pin traffic increases for 6+ months after posting
- Reseller/boutique niche is active on Pinterest

**Configuration:**
```env
# Pinterest API access token (get from your Pinterest app dashboard)
PINTEREST_ACCESS_TOKEN=

# Max pins to create + post per day (5–10 is safe)
AMP_MAX_PINS_PER_DAY=10

# Pinterest board IDs (get from your boards, e.g., https://pinterest.com/YOUR_ID/BOARD_ID/)
PINTEREST_BOARD_TABBY=12345678901234567
PINTEREST_BOARD_ROGUE=12345678901234568
PINTEREST_BOARD_BROOKLYN=12345678901234569
PINTEREST_BOARD_WALLETS=12345678901234570
```

### Database Tables

**Review** — Customer-submitted reviews (moderated)
```
id, productId, orderId, author, email, rating, title, body, status, createdAt, publishedAt
```

**PinterestPin** — Generated and posted pins
```
id, productId, imageUrl, boardName, pinterestPinId, status, createdAt, postedAt
```

**Status values:**
- Review: `PENDING` → `APPROVED` or `REJECTED`
- Pin: `DRAFT` → `POSTED` or `FAILED`

### Product Schema Updates

```prisma
model Product {
  // ... existing fields ...
  
  // Amplifier tracking
  ratingAvg      Decimal?    @db.Decimal(3, 2)
  ratingCount    Int         @default(0)
  
  // Relations
  reviews        Review[]
  pins           PinterestPin[]
}
```

### JSON-LD Integration

Product page includes `AggregateRating`:

```json
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "Coach Tabby Bag",
  "aggregateRating": {
    "@type": "AggregateRating",
    "ratingValue": "4.8",
    "ratingCount": "342",
    "bestRating": "5",
    "worstRating": "1"
  }
}
```

### Schedule

```
15 * * * *  →  runs every hour at :15 (review requests + pin generation + posting)
```

### Expected Behavior

**Week 1:**
- 10–20 review requests sent
- 50–70 pins generated (5–10/day)
- Pins start posting to Pinterest

**Month 1:**
- ~400 review requests sent
- ~300 pins posted across 4 boards
- First approved reviews appearing
- Star ratings starting to appear in SERP

**Month 3:**
- 1,000+ pins on Pinterest
- 50–100 reviews approved
- Visible star ratings on best-selling products
- Pinterest driving 2–5% of traffic

**Month 6:**
- 2,000+ pins (cumulative, some re-pins)
- 200+ reviews
- Average rating stabilized
- Pinterest driving 5–10% of traffic

---

## Implementation Checklist

### Pre-Deployment

- [ ] Run `npx prisma migrate dev --name bots_7_8_warden_amplifier`
- [ ] Deploy next.js app to Vercel (new `/api/reviews` and `/api/admin/alerts` endpoints)
- [ ] Add `WARDEN_MAX_PER_RUN`, `PRICE_THRESHOLD_PCT`, `MARKET_PRICE_THRESHOLD_PCT` to workers `.env`
- [ ] Add `PINTEREST_ACCESS_TOKEN`, `AMP_MAX_PINS_PER_DAY`, `PINTEREST_BOARD_*` to workers `.env`
- [ ] Run `npm install decimal.js` in workers directory
- [ ] Add Warden and Amplifier to scheduler in `workers/index.ts`
- [ ] Build workers: `npm run build`

### Testing Locally

```bash
cd workers

# Test Bot 7 (Warden)
npm run warden

# Test Bot 8 (Amplifier)
npm run amplifier
```

### Deployment to Fly.io

```bash
cd workers
fly deploy

# After deploy, SSH and install playwright browsers
fly ssh console
cd /app
npx playwright install --with-deps chromium
exit

# Check logs
fly logs -f
```

### Monitoring

**Warden alerts:**
```
GET /api/admin/alerts
```

**Review submissions:**
```
GET /api/admin/reviews?status=PENDING
```

**Stock check trends:**
```
SELECT productId, COUNT(*) as checks, 
       CAST(SUM(CASE WHEN soldOutMarker = true THEN 1 ELSE 0 END) AS FLOAT) / COUNT(*) as soldOutRate
FROM "StockCheck"
WHERE createdAt > NOW() - INTERVAL '7 days'
GROUP BY productId
ORDER BY checks DESC;
```

**Price drift:**
```
SELECT p.name, ph.price, ph.sourcePrice, ph.driftPct
FROM "PriceHistory" ph
JOIN "Product" p ON ph.productId = p.id
WHERE ph.recordedAt > NOW() - INTERVAL '24 hours'
  AND ABS(ph.driftPct) > 0.03
ORDER BY ph.driftPct DESC;
```

---

## Critical Decisions

### 1. Two-Failure Resilience

Warden requires **two consecutive failures** before marking a product OUT_OF_STOCK. This prevents network blips from nuking live products.

**Why not one failure?**
- Coach.com has occasional 503s
- Your ISP might have transient timeouts
- One bad check would cause false positives

**Why two?**
- Three cycles = 12 hours
- Statistically unlikely to be two real failures in a row
- If the product is REALLY gone, you'll catch it in next cycle

### 2. Price Drift Threshold (3%)

Coach's prices vary slightly day-to-day (sales, regional pricing, A/B tests). 3% is loose enough to ignore noise but tight enough to catch you undercutting yourself.

**Adjust if:**
- You see too many false positives → increase to 5%
- You're missing real changes → decrease to 2%

### 3. Market Price Threshold (20%)

If you're >20% above median resale price, something is wrong. Either:
- Your product is a rare variant
- You sourced it at an inflated price
- Your margin math is off

Admin gets alerted; you decide if it's legitimate.

### 4. Pinterest Drip Rate (5–10/day)

Too slow: takes 10+ months to build authority  
Too fast: Pinterest algorithm flags as spam

5–10/day hits the sweet spot: 150–300/month, 1,800+ in a year. By month 6, you're a credible visual source.

---

## Next Steps

1. **Deploy schema migration** — `npx prisma migrate deploy` (or `migrate dev` locally)
2. **Update worker env** — Add Warden + Amplifier configs
3. **Build and test locally** — `npm run warden && npm run amplifier`
4. **Deploy to Fly.io** — `fly deploy`
5. **Monitor first run** — Check `BotAlert` table for false positives
6. **Tune thresholds** — Adjust `PRICE_THRESHOLD_PCT`, `MARKET_PRICE_THRESHOLD_PCT` based on data

---

## Troubleshooting

**Warden marked everything OUT_OF_STOCK:**
- Check if Coach.com is blocking your IP
- Verify `PROXY_URL` if using residential proxy
- Review `SCRAPE_DELAY_MS` (might be too aggressive)

**Review requests not being sent:**
- Verify Resend API key is set in Vercel app
- Check `/api/orders/[number]/messages` is working (Closer dependency)
- Look for PENDING reviews in DB: `SELECT * FROM "Review" WHERE status = 'PENDING'`

**Pins not posting to Pinterest:**
- Verify `PINTEREST_ACCESS_TOKEN` is current (tokens expire)
- Check board IDs are valid: `SELECT DISTINCT "boardName" FROM "PinterestPin"`
- Review failed pins: `SELECT * FROM "PinterestPin" WHERE status = 'FAILED'`

**Stock checks failing silently:**
- Check `StockCheck` table for `failCount` > 1
- Verify product has `sourceUrl` set
- Review bot logs: `SELECT * FROM "AgentRun" WHERE bot = 'warden' ORDER BY createdAt DESC`

---

## The Big Picture

Warden gates the catalog; Amplifier converts the traffic.

Together they close the loop:
- **Warden** = trust (catalog is accurate, pricing is fair, images work)
- **Amplifier** = proof (customers reviewed it, thousands saw it on Pinterest)

Without them, you have a scraper that leaks reputation. With them, you have an automated business that gets smarter every day.

Deploy with confidence. 🚀
