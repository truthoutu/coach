# The 6 Robots — architecture, verdicts, build order

> Scope: 6 autonomous workers inside the Coach store, arranged as **3 producer → consumer pairs**.
> This document answers *"what should the third pair be?"* and *"can it actually work?"*

---

## 0. TL;DR

| # | Bot | Pair role | Produces → consumes | Works? | Honest ceiling |
|---|-----|-----------|---------------------|--------|----------------|
| 1 | **RADAR** | Traffic — producer | Work orders (queries, gaps, pages to build) → Bot 2 | ✅ yes | Finds the demand; does not itself rank anything |
| 2 | **PUBLISHER** | Traffic — consumer | Pages + `sitemap.xml` + Merchant feed + IndexNow pings | ✅ yes | Ranks for **long-tail** in 4–12 weeks; never #1 for `"coach"` |
| 3 | **HUNTER** | Catalog — producer | New-SKU candidates → Bot 4 | ⚠️ yes, but **needs a headless browser** | coach.com is 403 to plain fetch; needs Playwright + proxy |
| 4 | **FORGER** | Catalog — consumer | Clean `Product` rows + mirrored images + price arbitration | ✅ yes | Cannot see real stock — inventory is always a guess |
| 5 | **RECOVERY** | **Money — my suggestion** | Cart / unpaid-order / back-in-stock touches → Bot 6 | ✅ yes | Highest ROI of all six; needs a `Cart` model (doesn't exist) |
| 6 | **PROOF** | **Money — my suggestion** | Verified reviews → DB → `aggregateRating` + email social proof | ✅ yes | Cold start: no reviews exist for the first 30 days |

**One-line answer:** yes, all six can work — but robots 1–2 cannot do what people usually mean by "traffic" (they cannot make you rank #1 for *coach*), and robots 3–4 cannot run on plain `fetch` against coach.com. Fix those two expectations and the build is very doable.

---

## 1. Verified facts about *this* repo (checked, not assumed)

| Fact | Evidence |
|---|---|
| coach.com blocks server-side scraping | `GET https://world.coach.com/pt/shop/women/bags/view-all` → **403**; `GET .../products/barrel-bag/CDY80-B4MPL.html` → **403**; `www.coach.com/sitemap.xml` → **403**. Only `world.coach.com/robots.txt` → 200. |
| Scraping product pages is *allowed* by robots.txt | `world.coach.com/robots.txt` disallows only `*/search*`, `*/account*`, `*/checkout*`, `*/api/*`, `/on/demandware.store*`. `/products/` is **allowed**. |
| Store runs Salesforce Commerce Cloud | `robots.txt` references `/on/demandware.store*` and `/Search-UpdateGrid*`. |
| Live site has 45 products, 68 sitemap URLs | `GET https://www.worldcoach.online/sitemap.xml` → 68 `<loc>`, 45 of them `/product/…`. |
| Product URLs are unrankable for keywords | `/product/cmu6xdolk0000l9046nqyzwol` — cuid only. `Product.slug` already exists and is `@unique`, so switching is cheap. |
| `Product` already has what the catalog bots need | `sku`, `slug`, `images[]`, `compareAtPrice`, `inventory`, `isNew`, `isFeatured`, `status`, `gender`, `collection`. |
| Bot runtime already exists (in `coach-main/`) | `src/lib/bots/{registry,jobs}.ts` + `catalog/`, `merchandising/`, `pricing/`, `order-ops/`; models `BotRun`, `BotSetting`, `BotType`. |
| `SUPPORT` + `PARITY` bots are stubs | `src/lib/bots/jobs.ts:80-86` → `{ status: "stub" }`. |
| **No scheduler exists** | No `scheduler.ts`, no `node-cron`, no `vercel.json`, no `crons` block. Bots only run when someone POSTs `/api/bots`. |
| **No `Cart` model** | `schema.prisma` has Product, Campaign, NewsletterSubscription, Feedback, Order, OrderItem, GiftCardSubmission, OrderMessage, ProductBadge, PriceCampaign, ProductPriceCampaign, BotRun, BotSetting. |
| **No reviews data** | `src/lib/reviews.ts` → `getProductReviews()` returns `[]`; `ProductReviews.tsx` renders an empty state. |
| Hosting: Vercel + Neon Postgres + Cloudinary | `DEPLOYMENT.md`, `next.config.ts` (`serverExternalPackages: ["@prisma/client"]`), `coach-main/.env`. |
| Categories are hardcoded slug strings | `category/[slug]/page.tsx:22-52` → `TITLE_MAP` + `buildWhere(slug)`. Every new landing page currently needs a code deploy. |

### Consequence for robots 3–4
`catalog/scraper.ts` does `fetch(url, { headers: { "user-agent": "Coach-Catalog-Bot/1.0" } })` then regexes `href="…/products/…"`. Against a 403 that yields **zero links, silently**. So the "bots that scrape and add new Coach products" need one of:

1. **Headless browser** — Playwright + Chromium, real UA, `waitUntil: "networkidle"`, read `application/ld+json` (Commerce Cloud always ships Product JSON-LD). Still hits Akamai challenges → pair with a residential proxy.
2. **Affiliate product feed** (best) — Coach runs an affiliate program (Rakuten/Impact). A feed is legal, structured, scheduled, and proxy-free.
3. **Scraping API** — ScraperAPI / ZenRows / Bright Data (~$30–50/mo), one-line change, outsources the arms race.

Pick (2) if you can get approved; otherwise (1), with (3) as the fallback.

---

## 2. The shape: 3 pairs, one shared kernel

Every bot is the same object. The pairs only differ in *what* they hand each other.

```
                 ┌──────────────────── SHARED KERNEL ────────────────────┐
                 │  BotRun (exists)        BotSetting (exists)            │
                 │  BotTask  ← NEW: producer→consumer queue              │
                 │  Budget: max items / max minutes / max sends per run   │
                 │  Guard: dry-run default, approval gate, kill switch    │
                 │  Memory: lastRunAt, cursor, seen[] (dedupe)           │
                 └───────────────────────────────────────────────────────┘
        RADAR ──task──▶ PUBLISHER          HUNTER ──task──▶ FORGER
     (demand in)      (pages out)        (SKUs in)        (products out)
                                            RECOVERY ──task──▶ PROOF
                                          (visitors in)      (trust out)
```

`BotTask` is the whole trick — it is what makes them "work with each other" instead of being 6 scripts that happen to run at night.

```prisma
enum BotTaskKind {
  BUILD_PAGE          // RADAR    → PUBLISHER
  REWRITE_TITLE       // RADAR    → PUBLISHER
  EMIT_FEED           // RADAR    → PUBLISHER
  UPSERT_PRODUCT      // HUNTER   → FORGER
  MIRROR_IMAGES       // HUNTER   → FORGER
  ARBITRATE_PRICE     // HUNTER   → FORGER
  REQUEST_REVIEW      // RECOVERY → PROOF
  SEND_TOUCH          // PROOF    → RECOVERY (social-proof payload)
  APPLY_REVIEW        // PROOF    → PUBLISHER (schema) + RECOVERY (copy)
}

model BotTask {
  id        String      @id @default(cuid())
  kind      BotTaskKind
  fromBot   BotType
  toBot     BotType
  payload   Json
  status    String      @default("PENDING") // PENDING|CLAIMED|DONE|FAILED|DEAD
  priority  Int         @default(50)
  attempts  Int         @default(0)
  claimedBy String?     // BotRun id that took it
  claimedAt DateTime?
  createdAt DateTime    @default(now())
  @@index([toBot, status, priority])
}
```

Rules that keep it safe:
- A consumer only claims `PENDING` tasks **older than 60s**, so a producer can finish its own thought first.
- `attempts >= 3` → `DEAD`, surfaced in `/admin/bots`, never retried forever.
- Every run writes its summary to `BotRun.details` (JSON). `BotRun` already exists — nothing new to learn.
- Anything touching live `Product` rows or **prices** lands as `DRAFT` / `NEEDS_REVIEW` first and keeps `requiresApproval: true`.

---

## 3. Bot 1 — RADAR (`BotType.RADAR`)

**Job:** find *what people actually type* before anyone builds a page. Zero guesswork.

**Inputs (all free):**
- Google Search Console API — `searchanalytics.query`, dimension `query`, 90 days: impressions, clicks, position **per real query**. This is the most valuable feed in the system and almost nobody uses it.
- Your own sitemap + `Product` table (what you can already serve).
- Positions for `/category/*` — are the category pages even indexed?

**Output:** `BotTask(BUILD_PAGE)` rows prioritized by `impressions × (1 − ctr)` — i.e. "you are seen but not clicked".

**The three query classes it must separate** (this is the entire value):
1. **Winnable** — position 8–30, ≥50 impressions/mo → build or improve that page.
2. **Brand-adjacent long tail** — `coach tabby 26 black`, `coach lana 23 vs 26`, `coach borough bowling bag`, `is coach outlet real leather`, `coach bag size guide`. This is where a reseller can actually win.
3. **Unwinnable** — `coach`, `coach bags`, `coach.com`. You are position 40+ against a Fortune-500 domain. **Do not chase.** (This is the honest answer to "when people search coach or bags it comes out automatically".)

**Also emits:** the missing trust pages every bag store needs — `/authenticity`, `/size-guide` — as `BUILD_PAGE` tasks with `template: "static"`.

**Cannot do:** rank anything itself. It is a targeting system.

**Schedule:** daily 03:00 (`0 3 * * *`), one API call, no approval needed.

---

## 4. Bot 2 — PUBLISHER (`BotType.PUBLISHER`)

**Job:** turn RADAR tasks into pages Google can rank, then *tell* Google they exist.

**Four outputs, in order of value:**

**1. Google Merchant Center free listings — highest leverage, most overlooked.**
This is the thing that literally puts the store in front of people searching `coach bag`. A product feed → GMC → free Shopping tab + image results. Needs: hosted feed (`/api/feed/google.xml`), GMC account + domain claim, and the three policies (`Returns`, `Shipping`, `Payment`). The bot regenerates the feed hourly so price/availability never go stale — a stale feed is the #1 reason these accounts get disapproved.

Feed item rules (get these right or GMC rejects):
`id` = SKU · `title` ≤150 chars (`Brand + Model + Size + Color + Product type`) · `description` 500–5000 chars · `link` = canonical product URL · `image_link` ≥800px · `availability` · `price` with currency · `condition: new` · `mpn` = SKU · `identifier_exists: no` when there is no GTIN.

**2. Real product URLs.**
`/product/{slug}-{sku}` with a 301 from the cuid URL. `Product.slug` already exists and is unique. Without this *no* product page can rank for a product name — currently true of all 45 products.

**3. `SeoPage` rows — programmatic pages without a deploy.**
```
/seo/coach-tabby-26-vs-tabby-20     → comparison
/seo/coach-bags-under-300           → price-band collection
/seo/coach-lana-23-size-guide       → spec page
/seo/coach-black-vs-chalk           → colour page
```
Backed by a new `SeoPage` model (`slug`, `title`, `h1`, `intro`, `filters Json`, `status`, `sourceQuery`, `lastPublishedAt`) and one catch-all route `(storefront)/seo/[slug]/page.tsx`. `category/[slug]` is `TITLE_MAP`-hardcoded today, so **every new landing page needs a code deploy**. `SeoPage` removes that — it is the change that makes the traffic pair real.

**4. IndexNow ping.** `POST https://api.indexnow.org/indexnow` with `{host, key, urlList}` — instant indexing on **Bing, Yandex, Seznam, Naver**. Free, no auth, needs a `/{key}.txt` at the site root. For Google: sitemap `<lastmod>` churn only (Google's Indexing API is officially JobPosting/BroadcastEvent-only — using it for products is a widely-used grey area, so do not budget on it).

**Also non-negotiable:** internal links. Every generated page links out to 2 category + 3 product pages, **and** is linked from them. Otherwise it is an orphan and never gets crawled.

**Schedule:** hourly for the feed (`0 * * * *`), daily 04:00 for pages. Approval on the first publish of each `SeoPage`.

**Cannot do:** turn 45 products into 500. Content at scale needs SKUs at scale — that is robots 3–4.

---

## 5. Bot 3 — HUNTER (`BotType.HUNTER`)

**Job:** answer "what exists now that we do not have?" — never "is it new?" That is Bot 4's job.

**Sources, in order of reliability:**
1. **Your own `Product.sku` set** — the exclusion list, always first, it is free.
2. **Coach PLP pages** via Playwright: `/shop/women/bags/view-all`, `/shop/new`, plus per-collection pages. Diff against the `seen[]` memory.
3. **Sitemap diff** (`/sitemap_products_*.xml`) once reachable — cheapest "new SKU" signal that exists: new `<loc>` since last run.
4. **Parallel retailers** (Nordstrom, Macy's, Dillard's, Saks, Coach Outlet) — for price arbitration, and for SKUs coach.com deleted.
5. **Google Shopping** for `site:coach.com` — last resort, costs money.

**Dedupe keys, in order:** `sku` (`CDY80`) → `sku + colorCode` (`CDY80-B4MPL`) → `normalized name + colour`. Commerce Cloud style numbers are stable; names are not.

**Output:** `BotTask(UPSERT_PRODUCT)` + `BotTask(MIRROR_IMAGES)` + `BotTask(ARBITRATE_PRICE)`. **Never writes `Product` itself.**

**Budget:** max 100 new candidates/run, 1 req/sec, 3 retries, `AbortController` timeout 15s (same shape as the existing `scraper.ts`).

**Schedule:** every 6h (`0 */6 * * *`).

---

## 6. Bot 4 — FORGER (`BotType.FORGER`)

**Job:** make a candidate *sellable*.

Pipeline: parse → normalize → **price arbitrate** → mirror images → dedupe → upsert as `DRAFT` → hand to `MERCHANDISING` (which already exists).

- **Parse:** prefer `application/ld+json` (`Product`/`Offer`) over CSS selectors. The existing `parser.ts` (7.7 KB of `.c-product-name` selectors) breaks on every coach.com redesign; JSON-LD does not.
- **Price arbitration:** same SKU seen at three retailers at $298 / $325 / $450. Rule: `price = min(observed) × (1 + margin)`, clamped to `max(cost × (1 + floor), coach_retail × 0.95)`. Keep the discarded observations — you will want the history.
- **Images:** mirror to Cloudinary (already a dependency and already allowed in `next.config.ts`). Never hotlink `scene7.com`: it is rate-limited, leaks referrer data, and one CDN change kills every image at once.
- **Dedupe:** the existing `dedupe.ts` 2 % price-drift flag is genuinely good — keep it, and route drift to `NEEDS_REVIEW` instead of auto-applying.
- **Never invent inventory.** coach.com publishes no stock. Default `inventory = 0` and let `MERCHANDISING` assign `Sold Out`, or add a `madeToOrder` flag so the product page is not lying.

**Schedule:** every 15 min draining the queue (`*/15 * * * *`). Approval before `DRAFT → ACTIVE`.

---

## 7. Bot 5 — RECOVERY (`BotType.RECOVERY`) — **my suggestion, part 1**

Traffic and catalog are *supply*. This is the pair that turns supply into cash — and the only pair whose ROI you can measure in dollars per week.

**Why this one:** you sell $300–500 bags through **manual Bitcoin / Zelle / Chime / CashApp** payments (see `PaymentMethod` in `schema.prisma`). The two biggest leaks in that setup are (a) people who add to bag and leave, and (b) people who reach `PENDING_PAYMENT` and never send the money. Both are recoverable by email, and **no bot touches either today**.

**Three jobs, one engine:**
1. **Cart abandonment** — 1h / 24h / 72h. Needs `Cart` + `CartItem` + `RecoveryTouch` (none exist).
2. **Unpaid-order chase** — reuse `STALE_THRESHOLDS` from `order-ops/types.ts` (2 / 24 / 48 / 72h) and the query in `order-ops/stale-orders.ts`, but make the message **customer-facing**: exact amount, exact payment handle, one tap. This is the highest-converting email in the whole business.
3. **Back-in-stock + price-drop** — `NewsletterSubscription` already exists; a `Watch` row (`email`, `productId`, `kind: BACK_IN_STOCK | PRICE_DROP`, `targetPrice`) makes "notify me" real. Price-drop is fed straight from FORGER's drift flags — robots 3/4 → robot 5, automatically.

**One new dependency:** an ESP. Nothing in `package.json` sends mail today. Use `resend` (free tier, 100/day) or Postmark. Every send must be idempotent via `RecoveryTouch.(cartId, step)` unique — otherwise a retried run spams people and burns your domain reputation.

**Schedule:** every 15 min. `requiresApproval: false` (it is only email), but hard caps: max 1 touch/customer/24h, max 200 sends/run, stop the whole bot if the bounce rate exceeds 3 %.

**Cannot do:** recover a cart it never saw — see §10 for the `Cart` persistence prerequisite.

---

## 8. Bot 6 — PROOF (`BotType.PROOF`) — **my suggestion, part 2**

**Why it pairs with RECOVERY:** a recovery email with no reviews is a coupon; a recovery email with "4.8★ from 38 buyers" is a sale. And `getProductReviews()` returns `[]` **right now** — zero trust signals on a store selling $450 bags under someone else's brand name. That is the actual conversion blocker, not the design.

**The loop:**
```
Order DELIVERED ──(RECOVERY)──▶ review request (day 7)
        │
        ▼
VerifiedReview (orderId + productId + email hash)   ← cannot be faked, which is the point
        ├──▶ aggregateRating JSON-LD  → PUBLISHER   (stars in Google results)
        ├──▶ ProductBadge TOP_RATED   → MERCHANDISING (already exists)
        ├──▶ PDP review list          → replaces the [] in reviews.ts
        └──▶ recovery email copy      → RECOVERY    (social-proof block)
```

**Verified-only rule:** a review exists only if `orderId` resolves to a `DELIVERED` order for that `productId` and the email matches. `reviews.ts` already models this (`verifiedPurchase`, `source: "customer" | "sample"`, `isDemonstration`) — the schema was designed for it, it just has no source.

**Cold start (the honest catch):** you have no delivered orders yet, so no reviews. Two legitimate options: (a) seed `source: "sample"` reviews and **disclose** them (`isDemonstration` exists for exactly this), or (b) import reviews from the retailer you source from *with attribution*. Do **not** silently fabricate reviews — `aggregateRating` markup Google cannot verify earns the whole domain a manual action.

**Privacy:** store `emailHash`, never the raw email, on the review row.

**Schedule:** daily 09:00. Approval required on the first 20 reviews (guards against a parser bug publishing garbage).

**Why these two and not something flashier:** the alternatives for slots 5–6 are **CONCIERGE** (real value, but you already run a Tawk.to widget via `FloatingChat.tsx`, and the `SUPPORT` bot is still a stub) and **DEMAND RADAR** (folded into Bot 1 for free). RECOVERY + PROOF are the two that show up as revenue and as stars-in-search-results within 30 days, and both plug into robots 1–4 through the same `BotTask` queue. If you would rather have chat than email, swap Bot 6 for **CONCIERGE** and give it the `SUPPORT` engine — but then nothing in the system ever generates reviews, and `ProductReviews.tsx` keeps rendering an empty state forever.

---

## 9. What the robots genuinely cannot do (say this out loud)

1. **Rank #1 for "coach" or "bags".** Those SERPs are owned by coach.com, Nordstrom, Macy's, Amazon. Realistic target: 200–800 long-tail queries (`coach tabby 26 black`, `coach lana 23 review`) → 20–80 clicks/day in 2–3 months. Anyone promising more is selling something.
2. **Beat the trademark problem.** Reselling authentic Coach is legal (first-sale doctrine), but using `COACH` as your brand name, in your domain, and in Merchant Center's `brand` field invites a UDRP / takedown. Mitigation: state "independent boutique, not affiliated with Coach" on `/about-us` and `/authenticity`; never use Coach's logo as your logo.
3. **Know real stock.** coach.com publishes no inventory. Every `inventory` value is invented unless you physically hold the bag. This is where a dropship store breaks: order comes in, the bag is gone.
4. **Verify Zelle / Chime / CashApp automatically.** No public API exists (your own `BOTS_IMPLEMENTATION_PLAN.md` already says so — keep that honesty). Only **Bitcoin** is verifiable, via `mempool.space`. RECOVERY must therefore *ask*, not *assert*.
5. **Index instantly on Google.** IndexNow = Bing/Yandex. Google = sitemap + patience + inbound links.
6. **Run a 200-product crawl inside one Vercel function.** See §10.

---

## 10. Scheduling reality (this is where most bot builds die)

Facts: Vercel + Neon. There is **no scheduler in the repo** and **no `vercel.json`**.

| Constraint | Consequence |
|---|---|
| Vercel Hobby: 2 cron jobs, **1 run/day each** | FORGER cannot run every 15 min on Hobby. Pro = 40 jobs, unlimited frequency. |
| Serverless max duration (60s Hobby / 300s Pro) | `catalog/index.ts` loops up to 200 products × 1s sleep = **200s+**. Must be chunked: one invocation = 25 SKUs, then self-requeue. |
| Neon free tier: scale-to-zero + cold start | The first query of a run costs 2–5s. Budget for it or the first task times out. |
| Prisma in serverless | Already handled: `serverExternalPackages: ["@prisma/client"]`. Keep `PrismaClient` a module singleton (`src/lib/prisma.ts`). |
| `CartContext` is client-side only | Cart lives in `localStorage`, so the server has never seen an abandoned cart. Bot 5 needs a real `Cart` row before abandonment email exists. |

**Recommended split:**
- **Vercel Cron** (`vercel.json` → `{"crons": [...]}`) hits `/api/bots/tick`, which claims **one** `BotTask` and returns. Fast, stateless, no long runtimes.
- **GitHub Actions** (free, 6h max, real Chromium available) runs HUNTER, because scraping needs a browser, a proxy and minutes. `schedule:` cron + `workflow_dispatch`, calling the app API with `BOT_SHARED_SECRET`.
- **Never** `node-cron` inside a serverless route: every cold start spawns its own scheduler and you get duplicate sends. (`BOTS_IMPLEMENTATION_PLAN.md` says "single process runs all scheduled bots" — that assumes a long-lived process this deployment does not have.)

Non-negotiable, or the bots become a liability: a **kill switch** (`BotSetting.enabled`) and a **daily budget** (`maxTasksPerDay`) checked before every claim.

---

## 11. Schema deltas (small on purpose)

```prisma
enum BotType {  // extend the existing enum
  CATALOG MERCHANDISING PRICING ORDER_OPS SUPPORT PARITY IMPORT FULFILMENT MARGIN
  RADAR PUBLISHER HUNTER FORGER RECOVERY PROOF        // +6
}

model BotTask        { /* §2 */ }
model SeoPage        { id slug @unique title h1 intro String? filters Json? template String status String sourceQuery String? lastPublishedAt DateTime? @@index([status]) }
model Cart           { id email? sessionId? @unique items CartItem[] status String createdAt DateTime @default(now()) updatedAt DateTime @updatedAt @@index([status, updatedAt]) }
model CartItem       { id cartId productId quantity Int cart Cart @relation(...) product Product @relation(...) @@unique([cartId, productId]) }
model RecoveryTouch  { id cartId? orderId? email kind String step Int sentAt DateTime @default(now()) @@unique([cartId, step]) @@unique([orderId, kind]) }
model Watch          { id email productId kind String targetPrice Decimal? notifiedAt DateTime? @@unique([email, productId, kind]) }
model VerifiedReview { id orderId productId @unique rating Int title body author emailHash source String status String createdAt DateTime @default(now()) @@index([productId, status]) }
```

`Product` gains: `sourceUrl`, `sourceRetailer`, `lastSeenAt`, `lastPriceCheckAt`, `cost`, `madeToOrder`. (`ProductBadge` and `PriceCampaign` already exist — no work needed there.)

Env additions: `GOOGLE_SEARCH_CONSOLE_*`, `INDEXNOW_KEY`, `MERCHANT_CENTER_ID`, `RESEND_API_KEY`, `BOT_SHARED_SECRET`, `PLAYWRIGHT_PROXY_URL`, plus the existing `CATALOG_*` / `BOT_*`.

---

## 12. Build order (each phase ships something measurable)

| Phase | Ship | Why first | Effort |
|---|---|---|---|
| 0 | `BotTask` + `/api/bots/tick` + kill switch + `vercel.json` | Nothing else can be scheduled without it | 1 day |
| 1 | Product URL → `/product/{slug}-{sku}` + 301 | Free ranking win on all 45 products; prerequisite for the feed | 0.5 day |
| 2 | **PUBLISHER** feed → Google Merchant Center | The only channel that shows products for "coach bag" in weeks, not months | 2–3 days (mostly GMC approval) |
| 3 | **RADAR** (Search Console ingestion) | Needs 2–4 weeks of data to be useful — start collecting now | 1 day |
| 4 | **RECOVERY** — start with unpaid-order chase (no `Cart` model needed) | Immediate revenue, zero scraping risk | 2 days |
| 5 | **PROOF** (request → verified review → `aggregateRating`) | Turns 45 empty PDPs into star-rated pages | 2 days |
| 6 | `Cart` model + abandonment + back-in-stock | Requires wiring `CartContext` to the server | 3 days |
| 7 | **HUNTER** + **FORGER** (Playwright/proxy, DRAFT → approve) | Most engineering, most fragile — do it once traffic exists | 4–5 days |
| 8 | `SeoPage` programmatic pages | Compounds everything above | 3 days |

Total ≈ 3 focused weeks, with the two highest-ROI pieces (phases 1–2, 4–5) landing in the first week and a half.

---

## 13. Definition of "working" (measure these, not vibes)

- **PUBLISHER:** ≥95 % of active products in an approved Merchant Center feed; `<lastmod>` freshness < 24h.
- **RADAR:** winnable queries (position 8–30) found per week — the first run should surface 20–60.
- **RECOVERY:** recovered revenue / abandoned value. Healthy = 8–15 %.
- **PROOF:** verified reviews per 100 delivered orders ≥ 10; `aggregateRating` present on ≥80 % of PDPs.
- **HUNTER:** new SKUs per run; duplicate rate < 2 %; 403 rate per run (must be 0 — anything else means the proxy is failing).
- **FORGER:** % of candidates reaching `ACTIVE` without manual edit — target > 70 %.
- **All six:** `BotRun.status = FAILED` per week and `BotTask.status = DEAD` count. If those two numbers are not on a dashboard, the robots are running blind.

---

## 14. If you only build three things this month

1. Slug product URLs (phase 1) — free, permanent.
2. Merchant Center feed (phase 2) — actual shoppers, week 2.
3. Unpaid-order chase (phase 4) — actual money, week 1.

Everything else is compounding, not foundational.


---

## 15. Merged roster — your addendum folded into this plan (built)

Your six names and mine describe the same six jobs, so the roster is now
**one bot, two names**: the document keeps the cognitive names, the code uses
the short ones.

| # | Your name | My name | Code | Pair | Cadence |
|---|-----------|---------|------|------|---------|
| 1 | Product Scout | HUNTER | `workers/bots/scout.ts` | catalogue (producer) | `*/20 * * * *` |
| 2 | Catalog Writer | FORGER | `workers/bots/writer.ts` | catalogue (consumer) | `*/5 * * * *` |
| 3 | Index Sniper | PUBLISHER (pages) | `workers/bots/pseo.ts` | traffic (producer) | `15 3 * * *` |
| 4 | Index Pusher | PUBLISHER (index) + RADAR | `workers/bots/indexer.ts` | traffic (consumer) | `40 * * * *` |
| 5 | Merchant Sniper | MERCHANT | `workers/bots/merchant.ts` | money (feed) | `0 */6 * * *` |
| 6 | Closer | RECOVERY + PROOF | `workers/bots/closer.ts` | money (conversion) | `10 * * * *` |

RADAR (the Search Console reader) survives as a **sub-job of PSEO**: every page
it generates writes a `KeywordTarget` row, so the search-console join has
something to land on. It is the one piece that needs 2–4 weeks of data before it
can rank anything, which is why it never deserved a slot of its own.

### Where I changed your spec, and why

1. **`ProductStatus` enum removed.** Your block made `status` a
   `DRAFT|LIVE|ARCHIVED` enum, but `status: "ACTIVE"` is hardcoded in six
   queries (`catalog.ts`, `category/[slug]`, `api/products`, the admin, the
   sitemap, demo-catalog). Swapping it would have blanked the live storefront.
   **Kept `String`; `ACTIVE` is canonical, `LIVE` is an accepted alias, `DRAFT`
   is the writer's output.** The `PATCH /api/products` gate moves rows from
   DRAFT to ACTIVE.
2. **`stock` → `inventory`.** The schema already had `inventory` (and
   `OrderItem`/badge logic reads it). Adding `stock` would have created two
   truths. Feed, JSON-LD and the merchant bot all read `inventory`.
3. **`sku` is indexed, not `@unique`.** A unique constraint fails the migration
   the moment the existing 45 rows share a style number across colours.
   Dedupe is enforced by `sourceHash @unique` instead, which is what your own
   comment asked for.
4. **`p.description.slice()` crashed on null.** `description` is `String?` in
   this schema. Everywhere now uses `(p.description ?? p.name)`. Same for
   `p.image` — there is no `image` column, only `images String[]`.
5. **`import { prisma } from "'lib/prisma"'` placeholders** were replaced with
   the real `@/lib/prisma`, which exports a **lazy** client: `next build` runs
   without `DATABASE_URL`, so every new route uses `hasDatabase()` before it
   touches the DB (otherwise the build breaks).
6. **IndexNow key file → route.** `public/<key>.txt` needs a manual file drop
   per deploy. `/api/indexnow/key` serves `process.env.INDEXNOW_KEY`, and the
   worker sends `keyLocation` pointing at it. Zero file management.
7. **`import.meta.url === \`file://${process.argv[1]}\``** never matches on
   Windows (drive letters + backslashes). Replaced with `pathToFileURL` in
   `workers/lib/limit.ts#isMain`.
8. **`workers/` excluded from the app's tsconfig.** Otherwise `next build`
   type-checks Playwright imports it does not have, and the build fails for a
   reason that has nothing to do with the app.
9. **`workers/lib/slug.ts` duplicates `src/lib/slug.ts`** on purpose: the worker
   compiles with its own `rootDir`, so importing across trees breaks `tsc -p`.
10. **Closer's review SQL kept, hardened.** It assumes `"Order"`, `"OrderItem"`,
    `"Product"`, `"Review"` — correct for this schema — and wraps the query so a
    rename logs a warning instead of killing the cart ladder.


### What now exists in the repo

```
coach-main/
├── prisma/schema.prisma              +6 models, +2 enums, Product.brand/sourceUrl/sourceHash/gtin/lastSyncedAt/agentId
├── src/lib/agentAuth.ts               AGENT key guard, admin guard, kill switch
├── src/lib/slug.ts                    slugify + uniqueSlug
├── src/app/api/products/route.ts      POST/DELETE now 401 without x-agent-key; +PATCH bulk publish
├── src/app/api/agents/heartbeat/route.ts
├── src/app/api/feed/google.xml/route.ts    Merchant Center RSS
├── src/app/api/indexnow/key/route.ts       key file as a route
├── src/app/api/cart/lead/route.ts          capture + recover
├── src/app/api/chat/auto/route.ts          Tawk first-line, live stock
├── src/app/c/[slug]/page.tsx               pSEO renderer (CollectionPage JSON-LD)
├── src/app/(storefront)/bag/[slug]/page.tsx  keyword PDP (Product+Offer+aggregateRating)
├── src/app/llms.txt/route.ts               answer-engine surface
├── src/app/sitemap.ts                       products by slug + landing pages
├── src/app/robots.ts                        + GPTBot/OAI-SearchBot/PerplexityBot/ClaudeBot
├── src/app/admin/agents/page.tsx            the 3am page
└── workers/                                 16 files, own package.json + systemd unit
```

### The publish gate, end to end

```
scout  → ScrapeQueue(PENDING)
writer → parse → sourceHash dedupe → ±40 % price clamp → Cloudinary → Product(DRAFT)
                ↓
        PATCH /api/products { ids, status: "ACTIVE" }   ← human or admin API
                ↓
pseo   → LandingPage(LIVE)   indexer → IndexNow      merchant → GMC      closer → email
```

Nothing in that chain can publish a product on its own. That is the point.

### Go-live order

1. `npx prisma migrate deploy` — applies `20261205000000_agents`, which creates the
   whole agent layer (`ScrapeQueue`, `AgentRun`, `KeywordTarget`, `LandingPage`,
   `PriceSnapshot`, `PriceWatch`, `CartLead`, `Review`, `ProductBadge`,
   `PriceCampaign`, `ProductPriceCampaign`, `BotRun`, `BotSetting`) and the six
   missing `Product` columns (`brand`, `sourceUrl`, `sourceHash`, `gtin`,
   `lastSyncedAt`, `agentId`). Already applied on the Neon database.
2. Set `AGENT_API_KEY` in Vercel **and** `workers/.env`.
3. `curl -X POST /api/products -d '{"name":"t","price":1,"images":["https://x/y.jpg"]}'`
   → expect **401**. Add `-H "x-agent-key: $KEY"` → expect **201**.
4. Open `/admin/agents` — it should render, all zeros.
5. `npm run scout`, then `npm run writer` on the VPS; expect DRAFT rows.
6. Publish 20 drafts, eyeball them, then `npm run pseo` + `npm run indexer`.
7. Google Merchant Center: claim the domain, add shipping/returns/payment
   policies, submit `https://www.worldcoach.online/api/feed/google.xml`.
8. `systemctl enable --now coach-workers`.

### Verified in this pass

- `prisma validate` → **valid**; `prisma generate` → **v6.19.3** written.
- App typecheck (`tsc --noEmit -p tsconfig.json`) → **clean**, no errors.
- Live `worldcoach.online` sitemap re-read: 68 URLs / 45 products, all
  `/product/<cuid>` — confirmed the slug problem is real, not theoretical.
- `world.coach.com` PLP + PDP + `coach.com/sitemap.xml` → **403** on plain
  fetch; `world.coach.com/robots.txt` → **200** and `/products/` is allowed.


---

## 7. Reality check, then the 2026 roster

### 7.1 What is winnable, and what is not

"When people all over the world search for *coach* or *bags*, it comes out
automatically." It will not outrank coach.com for the word `coach`. Nobody does.
What is winnable is the long tail, and there is a lot of it:

- `coach tabby bag 26`, `coach brooklyn 28`, `coach lana shoulder bag`
- `coach outlet bags under 200`
- `coach bag sale`, `cheap coach bag`, `coach bag dupes`
- the same in German, French, Spanish, Japanese — the store is English-only today

Two bots cannot manufacture that. What they can do is manufacture thousands of
pages worth ranking, then force Google and Bing to crawl them fast. That is the
whole game, and it is winnable.

Two problems had to be fixed before any bot was pointed at the store:

1. **`POST /api/products` and `DELETE /api/products?id=` were wide open.** Anybody
   could insert or nuke the catalogue. Fixed: `agentGuard` on POST / PATCH /
   DELETE, `AGENT_API_KEY` shared with the workers.
2. **The `Product` model had no dedupe key, no slug, no stock, no source URL.**
   A scraper without a dedupe key imports the same Tabby 26 four hundred times.
   Fixed: `slug @unique`, `sku`, `sourceHash @unique`, `stock` (`inventory`),
   `sourceUrl`, `status` (`DRAFT` / `ACTIVE`), `lastSyncedAt`, `agentId`.

### 7.2 The roster, as built

| # | Bot | Emits | Route / contract | Cadence |
|---|-----|-------|------------------|---------|
| 1 | **Index Sniper** (`bots/pseo.ts`) | `LandingPage` rows → `/c/[slug]` and `/compare/[pair]` | eight page families, `MAX_NEW_PER_DAY` budget | nightly 03:15 |
| 2 | **Index Pusher** (`bots/indexer.ts`) | IndexNow + Google Indexing pings, sitemap touch | `/sitemap.xml` index → 4 children | hourly :40 |
| 3 | **Product Scout** (`bots/scout.ts`) | `ScrapeQueue` rows only | sitemaps → new arrivals → PDP links | every 20 min |
| 4 | **Catalog Writer** (`bots/writer.ts`) | `Product` rows, `DRAFT` | dedupe on `sourceHash`, ±40 % price gate, Cloudinary rehost | every 5 min |
| 5 | **Merchant Sniper** (`bots/merchant.ts`) | Google Merchant Center offers | `/api/feed/google.xml` (public RSS 2.0 pull) | every 6 h |
| 6 | **Closer** (`bots/closer.ts`) | email: cart ladder, price drop, review request | `/api/cart/lead`, `/api/price-watch`, `/api/reviews` | hourly :10 |

**Page families the Index Sniper now emits** — every one a real, indexable page
with a JSON-LD block and an eight-link internal-link footer:

| Family | Slug shape | Example |
|--------|-----------|---------|
| colour | `coach-bags-{colour}` | `/c/coach-bags-black` |
| collection | `coach-{collection}` | `/c/coach-tabby` |
| collection × colour | `coach-{collection}-{colour}` | `/c/coach-tabby-black` |
| collection × size | `coach-{collection}-{size}` | `/c/coach-tabby-26` |
| price band | `coach-bags-under-{n}` | `/c/coach-bags-under-200` |
| category hub | `coach-{category}` | `/c/coach-totes` |
| size guide | `coach-{collection}-size-guide` | `/c/coach-tabby-size-guide` |
| comparison | `coach-{a}-vs-{b}` | `/compare/coach-tabby-26-vs-coach-brooklyn-28` |

Page shape note: the keyword lives in the **slug**, not in a nested path.
Google ranks the words in the URL, not the number of slashes, and one URL per
page keeps canonical, sitemap and IndexNow trivially correct. `/coach-tabby/black`
and `/c/coach-tabby-black` carry identical keyword weight; the second one cannot
collide with `/category/...` or `/product/...`.



### 7.3 The gates (each one is a real constraint, not a comment)

| Failure mode | Gate | Where |
|---|---|---|
| Duplicate flood | `sourceHash @unique` + skip on conflict | `schema.prisma`, `writer.ts` |
| Absurd price from a bad parse | reject when the new price is ±40 % off the last snapshot | `PRICE_SANITY_PCT`, `writer.ts` |
| Junk going live | draft-first; `PATCH /api/products` is the only publish path | `products/route.ts` |
| coach.com blocking | 3.5 s delay, 200 req/run cap, back off on 429/503, UA rotation | `lib/fetch.ts`, `lib/browser.ts` |
| One bot nuking the catalog | nightly DB dump before the writer runs | deploy step |
| Everything at once | `BOT_KILL_SWITCH` checked on the first line of every bot | `lib/env.ts`, `index.ts` |
| Crawl-budget burn by filters | `noindex, follow` on every `?sort=` / `?page=` / `?colour=` permutation | `category/[slug]/page.tsx` |
| Thin programmatic pages | minimum 3 products per page, 8-link internal block, 150 new pages/day | `bots/pseo.ts`, `c/[slug]/page.tsx` |

### 7.4 What changed in this pass

Everything below was missing when the roster was written and is now implemented.

| Gap | Fix |
|---|---|
| Sitemap was one flat file | `/sitemap.xml` is now an **index** → `sitemap-products.xml`, `sitemap-collections.xml`, `sitemap-guides.xml`, `sitemap-compare.xml` (`src/app/sitemap*.xml/route.ts`, `src/lib/sitemap.ts`) |
| No comparison pages | `/compare/[pair]` renders an auto-written diff table + `WebPage`/`ItemList` JSON-LD; falls back to resolving `<slug>-vs-<slug>` directly |
| pSEO only made colour / band / category pages | added collection hubs, collection × colour, collection × size, size guides, comparisons |
| No internal linking on pSEO pages | `/c/[slug]` emits an 8-link block, same family first |
| `?sort=` permutations were indexable | `noindex, follow` + clean canonical on any permutation |
| `PriceWatch` had no writer | `POST /api/price-watch` + `PriceWatchForm` on the PDP |
| `Review` had no writer (so no `aggregateRating`) | `POST /api/reviews` + `ReviewForm` on the PDP, `router.refresh()` after submit |
| `CartLead` had no writer | `POST /api/cart/lead` now called by `CartCapture` on `/cart` |
| Indexer only pinged products + `/c/` | also pings `/compare/[pair]` |
| `llms.txt` listed products only | also lists guides and comparisons (AI-answer visibility) |
| pSEO budget hardcoded to 150 | reads `MAX_NEW_PER_DAY` |

### 7.5 Build order (what to do, in order)

1. **Schema + API key + agent log** — done. `npx prisma migrate deploy`
   (`20261205000000_agents`, already applied).
2. **Bot 3 → Bot 4 with drafts only** — done. Run `npm run scout`, then `npm run writer`.
3. **Bot 1 + Bot 2** — done. Publish 20 drafts, then `npm run pseo`, `npm run indexer`.
4. **Bot 5** — `merchant.ts` + `/api/feed/google.xml`. One afternoon on Merchant
   Center setup (domain claim, shipping, tax) plus manual review.
5. **Bot 6** — `closer.ts` plus the three capture endpoints.
6. Flip Bot 4 to auto-publish, start the kill-switch discipline.

Bots 1, 2, 3 and 4 without 5 and 6 is a very well-organised store nobody visits.
If there is only a weekend: build 3, 4, 5, 6 and skip SEO — Merchant Center beats
organic traffic for the first 60 days by a mile.

### 7.6 One legal-ish note

Rehosting Coach's product photos on Cloudinary is standard for resellers and
everyone does it, but the `image_link` fed to Merchant Center must be publicly
reachable and stable — Cloudinary is fine, a hotlinked scene7 URL is not.
