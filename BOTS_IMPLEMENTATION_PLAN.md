# Coach Bots Implementation Plan

## Executive Summary

Build 6 specialized bots that automate the entire e-commerce operations pipeline for a Coach.com-inspired storefront. Each bot addresses a specific operational domain with production-grade reliability, observability, and safety controls.

---

## 1. Catalog Bot — Highest Priority

**Purpose**: Pull product data from `coach.com`, map to `Product` model, dedupe by SKU, flag price drift.

### Data Sources
- **Primary**: `https://world.coach.com/pt` (homepage → category pages → product detail pages)
- **PLP**: `https://world.coach.com/pt/shop/women/bags/view-all` (114 products)
- **PDP**: `https://world.coach.com/pt/products/{slug}/{sku}.html` (e.g., `barrel-bag/CDY80-B4MPL.html`)

### Extracted Fields (from scraped PDP)
| Field | Source | Example |
|-------|--------|---------|
| `name` | H1 title | "Barrel Bag" |
| `sku` | Style Number | "CDY80" |
| `price` | Price display | 225 € |
| `compareAtPrice` | Strike-through price | null |
| `currency` | Locale | "EUR" |
| `category` | Breadcrumb | "Bags" → "Shoulder Bags" |
| `subcategory` | Breadcrumb level 2 | "Shoulder Bags" |
| `gender` | Category path | "Women" |
| `collection` | Not explicit — infer from name/URL | "Barrel" |
| `images` | Scene7 CDN URLs | `coach.scene7.com/is/image/Coach/cdy80_b4mpl_a0` |
| `description` | Editor's Notes | "Based on an innovative design..." |
| `inventory` | Not public — default 0, override via admin | 0 |
| `isNew` | "New" badge on PLP | false |
| `isFeatured` | "Bestseller" badge on PLP | false |

### Deduplication Strategy
- **Primary key**: `sku` (Style Number: `CDY80`, `CEN80`, `CAM16`, etc.)
- **Composite fallback**: `slug` + `color_variant` (e.g., `CDY80-B4MPL` vs `CDY80-B4BK`)
- **Price drift detection**: Compare scraped `price` vs stored `price`; flag if `abs(new - old) / old > 0.02` (2%)

### Implementation
```
src/lib/bots/catalog/
├── scraper.ts          # HTTP client with retry, rate limiting, user-agent rotation
├── parser.ts           # Cheerio-based HTML → structured data
├── mapper.ts           # ScrapedData → ProductCreateInput
├── dedupe.ts           # SKU-based upsert with price drift flagging
├── image-mirror.ts     # Download Scene7 images → Cloudinary/local storage
├── index.ts            # Orchestrates full pipeline
└── types.ts            # TypeScript interfaces
```

### Schedule
- **Full crawl**: Every 6 hours (`0 */6 * * *`)
- **Delta check** (price drift only): Hourly (`0 * * * *`)

### Safety
- Requires approval before publishing (`requiresApproval: true`)
- Dry-run by default
- Max 200 products per run
- Respects `robots.txt` and rate limits (1 req/sec)

---

## 2. Merchandising Bot

**Purpose**: Decide what fills New Arrivals, which 4 products the hero rotates through, and which badge each card gets. Assigns "Almost Gone" from inventory thresholds and "Top Rated" from sell-through velocity.

### Decision Logic

#### New Arrivals (homepage section)
- Products with `isNew = true` AND `status = "ACTIVE"` AND `inventory > 0`
- Sorted by `createdAt` desc
- Limit: 12 products

#### Hero Rotation (4 slots)
1. **Slot 1**: Newest featured product (`isFeatured && isNew`)
2. **Slot 2**: Bestseller with highest sell-through (`Top Rated` badge)
3. **Slot 3**: Seasonal/campaign product (from `Campaign` where `isFeatured`)
4. **Slot 4**: "Almost Gone" urgency driver (lowest inventory > 0)

#### Badge Assignment (per product)
| Badge | Condition | Priority |
|-------|-----------|----------|
| `Sold Out` | `inventory <= 0` | 1 |
| `Almost Gone` | `inventory <= 3 && inventory > 0` | 2 |
| `Top Rated` | `sellThroughRate >= 0.7` (70% of stock sold in 30d) | 3 |
| `New Arrival` | `isNew && createdAt > 30d ago` | 4 |
| `Bestseller` | `isFeatured && sellThroughRate >= 0.5` | 5 |
| `Sale` | `compareAtPrice != null && compareAtPrice > price` | 6 |

### Sell-Through Velocity Calculation
```sql
-- For each product in last 30 days:
sellThroughRate = SUM(OrderItem.quantity) / (SUM(OrderItem.quantity) + inventory)
-- Only for orders with status IN ('CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED')
```

### Implementation
```
src/lib/bots/merchandising/
├── compute-badges.ts      # Core badge logic
├── select-hero.ts         # 4-slot hero selection
├── select-new-arrivals.ts # 12-slot new arrivals
├── sell-through.ts        # Velocity calculation
├── index.ts               # Orchestrates + writes to Product/Badge tables
└── types.ts
```

### New Models Needed
```prisma
model ProductBadge {
  id        String   @id @default(cuid())
  productId String
  type      BadgeType
  source    String   // "inventory" | "velocity" | "manual" | "campaign"
  createdAt DateTime @default(now())
  expiresAt DateTime?
  
  @@unique([productId, type])
}

enum BadgeType {
  SOLD_OUT
  ALMOST_GONE
  TOP_RATED
  NEW_ARRIVAL
  BESTSELLER
  SALE
}
```

### Schedule
- Every 4 hours (`0 */4 * * *`)
- Requires approval (`requiresApproval: true`)

---

## 3. Pricing Bot

**Purpose**: Write `price` and `compareAtPrice`, convert to EUR, enforce margin floor, run sale campaigns with start/end dates. Pairs with Black Friday bar so promo isn't hardcoded in JSX.

### Responsibilities
1. **FX Conversion**: USD → EUR using configurable rate (`BOT_EUR_RATE` env)
2. **Margin Floor**: Reject prices below `cost * (1 + marginFloor)` where `marginFloor` from `BOT_MARGIN_FLOOR` (e.g., 0.4 = 40%)
3. **Sale Campaigns**: Create `PriceCampaign` with start/end dates, discount %, eligible products
4. **Black Friday Integration**: Auto-activate BF campaign Nov 24–30, 20% off select styles

### Price Campaign Model
```prisma
model PriceCampaign {
  id          String   @id @default(cuid())
  name        String   // "Black Friday 2026"
  description String?
  discountPct Int      // 20
  startDate   DateTime
  endDate     DateTime
  isActive    Boolean  @default(false)
  products    ProductPriceCampaign[]
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

model ProductPriceCampaign {
  id            String   @id @default(cuid())
  campaignId    String
  productId     String
  originalPrice Decimal  @db.Decimal(10,2)
  salePrice     Decimal  @db.Decimal(10,2)
  compareAtPrice Decimal @db.Decimal(10,2)
  
  campaign   PriceCampaign @relation(fields: [campaignId], references: [id])
  product    Product       @relation(fields: [productId], references: [id])
  
  @@unique([campaignId, productId])
}
```

### Price Calculation Flow
```
1. Base price (from Catalog Bot) in USD
2. Apply margin floor: price = max(price, cost * (1 + marginFloor))
3. Convert to EUR: priceEUR = priceUSD * eurRate
4. If active campaign covers product: apply discount
5. Set compareAtPrice = original price (before discount)
6. Write to Product.price, Product.compareAtPrice
```

### Black Friday Campaign (Auto)
- **Trigger**: Cron checks date range Nov 24–30
- **Eligibility**: Products with `category = "Bags"` AND `inventory > 0`
- **Discount**: 20% (configurable via `BF_DISCOUNT_PCT`)
- **Code**: `BLACKFRIDAY` (stored in campaign for frontend)

### Implementation
```
src/lib/bots/pricing/
├── fx.ts                  # EUR rate fetch (ECB API) + fallback
├── margin.ts              # Margin floor enforcement
├── campaigns.ts           # CRUD for PriceCampaign
├── black-friday.ts        # BF-specific logic
├── calculator.ts          # Core price computation
├── index.ts               # Orchestrates
└── types.ts
```

### Schedule
- Hourly (`0 * * * *`) for FX + margin checks
- Daily at 02:00 for campaign activation/deactivation
- Requires approval (`requiresApproval: true`)

---

## 4. Order Ops Bot

**Purpose**: Watch `PENDING_PAYMENT`, advance status, nudge stale orders. **Critical limitation**: Bitcoin is verifiable (watch address via public mempool API and match amount + timestamp). Zelle and Chime have **no public API** — bot can only remind and prompt manual confirmation.

### State Machine
```
PENDING_PAYMENT → CONFIRMED → PROCESSING → SHIPPED → DELIVERED
       ↓              ↓
   CANCELLED      (manual)
```

### Bitcoin Verification (Automated)
- **Endpoint**: `https://mempool.space/api/address/{address}/txs` or `blockstream.info`
- **Match criteria**:
  1. Transaction output contains order's Bitcoin address
  2. Amount (satoshis) matches `order.total * btcRate` ± 1%
  3. Timestamp within `order.createdAt ± 2 hours`
  4. ≥ 1 confirmation (configurable)
- **Action**: Auto-advance to `CONFIRMED`

### Zelle / Chime (Manual Only)
- **No public API exists** — do not pretend otherwise
- Bot actions:
  1. Send reminder email to customer ("Complete your Zelle/Chime payment")
  2. Create admin task: "Verify payment for order #{number}"
  3. Log attempt with timestamp
  4. Escalate after 24h → 48h → 72h

### Stale Order Nudges
| Hours Since Created | Action |
|---------------------|--------|
| 2 | Friendly reminder email |
| 24 | Urgent reminder + admin notification |
| 48 | Final notice |
| 72 | Auto-cancel (configurable), restock inventory |

### Implementation
```
src/lib/bots/order-ops/
├── bitcoin.ts          # Mempool API client + verification
├── reminders.ts        # Email templates + send logic
├── state-machine.ts    # Status transitions + guards
├── stale-orders.ts     # Cutoff queries + escalation
├── zelle-chime.ts      # Manual verification workflow
├── index.ts            # Orchestrates
└── types.ts
```

### Schedule
- Every 15 minutes (`*/15 * * * *`)
- **No approval required** for reminders (`requiresApproval: false`)
- **Approval required** for auto-cancel

### Safety
- Idempotent: track `lastCheckedAt` on Order
- Audit log every status change
- Manual override always available in admin

---

## 5. Support Bot

**Purpose**: Sizing, shipping, returns, "where's my order" by order number. **Must scope to matching email** so it doesn't leak other customers' data.

### Capabilities
| Intent | Data Access | Response |
|--------|-------------|----------|
| "Where's my order #123?" | Order + OrderItems (scoped to email) | Status, tracking, estimated delivery |
| "What's my size?" | Product measurements + size guide | Size chart + fit notes |
| "Shipping to Portugal?" | Shipping config + country rules | Cost, timeline, duties |
| "Return policy?" | Static content + order eligibility | Policy + RMA link if eligible |
| "Exchange for size M?" | Inventory check + order items | Availability + swap instructions |

### Email Scoping (Security Critical)
```typescript
// EVERY query must include email filter
const order = await prisma.order.findFirst({
  where: { number: orderNumber, email: customerEmail }
});
if (!order) throw new Error("Order not found or access denied");
```

### Knowledge Base
- Structured Markdown/JSON in `src/lib/bots/support/knowledge/`
- Versioned, searchable (FTS or vector)
- Admin-editable via CMS

### Implementation
```
src/lib/bots/support/
├── intents.ts           # Intent classification (keyword + LLM)
├── knowledge.ts         # KB retrieval
├── order-lookup.ts      # Scoped order queries
├── sizing.ts            # Size charts + fit logic
├── shipping.ts          # Shipping rules by country
├── returns.ts           # RMA generation + eligibility
├── responses.ts         # Template rendering
├── index.ts             # Main handler
└── types.ts
```

### API Exposure
- `POST /api/bots/support/chat` — Stateless, sessionless
- Rate limited: 10 req/min per IP
- Logs all queries (anonymized) for analytics

### Schedule
- On-demand (chat API)
- No cron

---

## 6. Parity/QA Bot

**Purpose**: Diff build against Coach's tokens and structure, catch `#c0392b` that crept back in, dead nav links, missing badges, Lighthouse regressions. Cheap to run, catches slow decay after redesign.

### Checks

#### 1. Design Token Parity
- Extract Coach's CSS custom properties from scraped CSS (`_ref/_scrape/*.css`)
- Compare against `src/app/globals.css` and Tailwind config
- Flag divergences: colors, spacing, typography, shadows, border-radius

#### 2. Color Regression
- Specific check for `#c0392b` (Coach red) vs any hardcoded hex in codebase
- Allowlist: only in `globals.css` as `--coach-red`

#### 3. Navigation Integrity
- Crawl all `<a href>` in build output
- Verify each resolves to 200 (internal) or known external
- Flag 404s, redirect chains > 2

#### 4. Badge Coverage
- Every `ProductCard` in build must render badge if product has badge
- Snapshot test: render ProductCard with each badge type → compare pixels

#### 5. Lighthouse CI
- Run `lighthouse-ci` on key routes: `/`, `/category/...`, `/product/...`, `/cart`, `/checkout`
- Thresholds: Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 90, SEO ≥ 90
- Fail build on regression > 5 points

#### 6. Structural Parity
- Compare DOM structure of key pages (home, PLP, PDP) against Coach scraped HTML
- Use tree-diff: flag missing sections, extra wrappers, class name drift

### Implementation
```
src/lib/bots/parity/
├── tokens.ts           # Token extraction + comparison
├── colors.ts           # Color regression detection
├── nav.ts              # Link checking
├── badges.ts           # Badge rendering verification
├── lighthouse.ts       # LHCI wrapper
├── structure.ts        # DOM tree diff
├── report.ts           # Unified report generator
├── index.ts            # Orchestrates + exits with code
└── types.ts
```

### Schedule
- On every PR (GitHub Actions)
- Nightly (`0 2 * * *`) against production
- **No approval** — fails CI on regression

### Output
- JSON report → `parity-report.json`
- Annotated screenshots for visual diffs
- GitHub PR comment with summary

---

## Shared Infrastructure

### Bot Runtime Models (Prisma)
```prisma
enum BotType {
  CATALOG
  MERCHANDISING
  PRICING
  ORDER_OPS
  SUPPORT
  PARITY
  IMPORT         // legacy
  FULFILMENT     // legacy
  MARGIN         // legacy
  ORDER_OPS      // legacy
}

enum BotRunStatus {
  QUEUED
  RUNNING
  SUCCEEDED
  FAILED
  NEEDS_REVIEW
  CANCELLED
}

model BotRun {
  id          String       @id @default(cuid())
  type        BotType
  status      BotRunStatus @default(QUEUED)
  trigger     String       // "schedule" | "manual" | "webhook"
  summary     String?
  details     Json?
  startedAt   DateTime?
  finishedAt  DateTime?
  createdAt   DateTime     @default(now())
  updatedAt   DateTime     @updatedAt
}

model BotSetting {
  id            String   @id @default(cuid())
  type          BotType  @unique
  enabled       Boolean  @default(true)
  schedule      String?  // cron expression
  config        Json?    // bot-specific config
  lastRunAt     DateTime?
  nextRunAt     DateTime?
  updatedAt     DateTime @updatedAt
}
```

### Bot Registry (Updated)
```typescript
// src/lib/bots/registry.ts
export const BOT_REGISTRY: BotDefinition[] = [
  { type: BotType.CATALOG,        name: "Catalog Bot",        purpose: "Scrape coach.com, upsert products, flag price drift",                    defaultSchedule: "0 */6 * * *", requiresApproval: true },
  { type: BotType.MERCHANDISING,  name: "Merchandising Bot",  purpose: "Select New Arrivals, hero rotation, assign badges from inventory/velocity", defaultSchedule: "0 */4 * * *", requiresApproval: true },
  { type: BotType.PRICING,        name: "Pricing Bot",        purpose: "FX conversion, margin floor, sale campaigns, Black Friday automation",       defaultSchedule: "0 * * * *",   requiresApproval: true },
  { type: BotType.ORDER_OPS,      name: "Order Ops Bot",      purpose: "Chase unpaid orders, Bitcoin auto-verify, Zelle/Chime manual workflow",       defaultSchedule: "*/15 * * * *", requiresApproval: false },
  { type: BotType.SUPPORT,        name: "Support Bot",        purpose: "Sizing, shipping, returns, order lookup with email scoping",                  defaultSchedule: null,            requiresApproval: false },
  { type: BotType.PARITY,         name: "Parity/QA Bot",      purpose: "Design token diff, color regression, nav links, badge coverage, Lighthouse", defaultSchedule: "0 2 * * *",    requiresApproval: false },
];
```

### Scheduler
- Use `node-cron` or `bullmq` for production
- Single process runs all scheduled bots
- Each bot run creates `BotRun` record
- Webhook endpoint for manual triggers: `POST /api/bots/run`

### Observability
- Structured logging (pino) with `botRunId` correlation
- Metrics: duration, products processed, errors, drift flags
- Alerting: failed runs, price drift > 10%, stale orders > 72h

---

## Environment Variables Required

```env
# Catalog
CATALOG_SOURCE_URL=https://world.coach.com/pt
CATALOG_MAX_PRODUCTS=200
CATALOG_RATE_LIMIT_MS=1000

# Pricing
BOT_EUR_RATE=0.92              # Fallback; overridden by ECB API
BOT_MARGIN_FLOOR=0.4           # 40% minimum margin
BOT_FEE_RATE=0.029             # Payment processor fee
BOT_SHIPPING_COST=15           # Base shipping cost USD
BF_DISCOUNT_PCT=20
BF_START_DATE=2026-11-24
BF_END_DATE=2026-11-30

# Order Ops
BITCOIN_CONFIRMATIONS_REQUIRED=1
BTC_PRICE_API=https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd
STALE_ORDER_HOURS_1=2
STALE_ORDER_HOURS_2=24
STALE_ORDER_HOURS_3=48
STALE_ORDER_HOURS_4=72
AUTO_CANCEL_AFTER_HOURS=72

# Support
SUPPORT_KB_PATH=./src/lib/bots/support/knowledge

# Parity
COACH_CSS_SNAPSHOT_DIR=./_ref/_scrape
LHCI_THRESHOLD_PERFORMANCE=90
LHCI_THRESHOLD_ACCESSIBILITY=95

# General
DATABASE_URL=postgresql://...
NODE_ENV=production
```

---

## Implementation Order

| Phase | Bots | Rationale |
|-------|------|-----------|
| 1 | **Catalog** + **Prisma extensions** | Foundation — all other bots need product data |
| 2 | **Pricing** | Revenue-critical; feeds Merchandising badges |
| 3 | **Merchandising** | Depends on Catalog + Pricing data |
| 4 | **Order Ops** | Operational; Bitcoin verification is unique value |
| 5 | **Support** | Customer-facing; can iterate independently |
| 6 | **Parity/QA** | CI gate; runs against built output |

---

## File Tree (Final)

```
src/lib/bots/
├── registry.ts              # Updated with 6 bot types
├── jobs.ts                  # Updated executeBot() for all 6
├── scheduler.ts             # Cron runner + BullMQ setup
├── catalog/
│   ├── scraper.ts
│   ├── parser.ts
│   ├── mapper.ts
│   ├── dedupe.ts
│   ├── image-mirror.ts
│   ├── index.ts
│   └── types.ts
├── merchandising/
│   ├── compute-badges.ts
│   ├── select-hero.ts
│   ├── select-new-arrivals.ts
│   ├── sell-through.ts
│   ├── index.ts
│   └── types.ts
├── pricing/
│   ├── fx.ts
│   ├── margin.ts
│   ├── campaigns.ts
│   ├── black-friday.ts
│   ├── calculator.ts
│   ├── index.ts
│   └── types.ts
├── order-ops/
│   ├── bitcoin.ts
│   ├── reminders.ts
│   ├── state-machine.ts
│   ├── stale-orders.ts
│   ├── zelle-chime.ts
│   ├── index.ts
│   └── types.ts
├── support/
│   ├── intents.ts
│   ├── knowledge.ts
│   ├── order-lookup.ts
│   ├── sizing.ts
│   ├── shipping.ts
│   ├── returns.ts
│   ├── responses.ts
│   ├── index.ts
│   └── types.ts
├── parity/
│   ├── tokens.ts
│   ├── colors.ts
│   ├── nav.ts
│   ├── badges.ts
│   ├── lighthouse.ts
│   ├── structure.ts
│   ├── report.ts
│   ├── index.ts
│   └── types.ts
└── shared/
    ├── prisma-extensions.ts
    ├── logging.ts
    ├── metrics.ts
    └── errors.ts
```

---

## Acceptance Criteria per Bot

| Bot | Must-Have |
|-----|-----------|
| **Catalog** | Scrapes 100+ products, upserts by SKU, flags >2% price drift, mirrors images |
| **Merchandising** | Hero 4 slots populated, New Arrivals 12 slots, all 6 badge types assigned correctly |
| **Pricing** | EUR prices written, margin floor enforced, BF campaign auto-activates Nov 24–30 |
| **Order Ops** | Bitcoin orders auto-confirmed, Zelle/Chime create admin tasks, stale nudges sent |
| **Support** | Order lookup scoped to email, 5 intents handled, KB searchable |
| **Parity** | Fails CI on `#c0392b` in code, dead links, missing badges, LH regression >5pts |

---

## Next Steps

1. **Extend Prisma schema** with `BotRun`, `BotSetting`, `ProductBadge`, `PriceCampaign`, `ProductPriceCampaign`
2. **Run migration** and seed
3. **Implement Catalog Bot** (Phase 1)
4. **Update registry + jobs + API** for new bot types
5. **Build admin UI** at `/admin/bots` for monitoring/triggering
6. **Iterate through phases** 2–6