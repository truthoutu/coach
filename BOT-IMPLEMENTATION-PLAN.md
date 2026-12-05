# 🤖 Bot Implementation Plan & Reality Check

## ✅ What You Already Have (Current Build)

### Core E-Commerce Platform
- **Next.js 16 + React 19** - Modern storefront with SSR/SSG
- **Prisma + PostgreSQL** - Database with Product, Order, Campaign models
- **Admin Dashboard** - `/admin` for manual product/campaign management
- **Shopping Cart & Checkout** - Full e-commerce flow
- **Multiple Payment Methods** - Bitcoin, Zelle, Chime, CashApp, Gift Cards
- **API Routes** - Products, Orders, Campaigns, Newsletter, Feedback
- **SEO Foundation** - `robots.ts`, `sitemap.ts`, metadata

### Database Schema (Current)
```prisma
Product {
  id, slug, name, price, images[], category, description,
  sku, inventory, isNew, isFeatured, status, createdAt, updatedAt
  // Missing: sourceUrl, sourceHash, gtin, brand, agentId, lastSyncedAt
}
```

---

## 🎯 Reality Check: "When people search for coach, it comes out automatically"

### ❌ What Won't Happen
- Your site **will NOT** outrank coach.com for "coach" or "coach bags"
- Google doesn't work that way - you can't manufacture #1 rankings with bots
- Coach.com has 20+ years of domain authority, millions of backlinks, official brand status

### ✅ What IS Achievable (The Long Tail Strategy)
You CAN win thousands of long-tail searches:
- **Product-specific**: "coach tabby bag 26 black", "coach willow saddle bag review"
- **Price-specific**: "coach bags under 200", "cheap coach crossbody"
- **Geography + intent**: "buy coach bag online worldwide shipping"
- **Multi-language**: Same searches in German, French, Spanish, Japanese (you're English-only now)

**The Bot Strategy**: Generate 1,000+ indexable pages targeting these specific, low-competition searches. This takes 3-6 months to see real traffic, not days.

---

## 🔥 Critical Security Issues (FIX BEFORE BUILDING BOTS)

### 🚨 Issue #1: Open Write Endpoints
**Current State**: `/api/products` POST and DELETE are **completely open**
```typescript
// CURRENT CODE - NO AUTHENTICATION!
export async function POST(request: Request) {
  const body = await request.json();
  // Anyone can create products!
}

export async function DELETE(request: Request) {
  const id = searchParams.get("id");
  // Anyone can delete products!
}
```

**Risk**: First bot you build becomes a public API for anyone to:
- Insert spam products
- Delete your entire catalog
- DOS your database

**Required Fix**: Add API key authentication (see implementation below)

---

## 📋 Schema Additions Required

Your current `Product` model is missing critical fields for bot automation:

```prisma
model Product {
  // ... your existing fields ...
  
  // ADD THESE:
  brand          String     @default("Coach")
  sourceUrl      String?    // Where we scraped it from
  sourceHash     String?    @unique // Dedupe key (sku+name+color hash)
  gtin           String?    // For Google Merchant Center
  stock          Int        @default(0) // Current inventory
  compareAtPrice Decimal?   @db.Decimal(10, 2) // ✅ You already have this!
  status         String     @default("DRAFT") // ✅ You have this as "ACTIVE"
  agentId        String?    // Which bot created it
  lastSyncedAt   DateTime?  // Last scrape timestamp
}

// NEW MODELS FOR BOT AUTOMATION:
model ScrapeQueue {
  id        String      @id @default(cuid())
  sourceUrl String      @unique
  status    QueueStatus @default(PENDING)
  payload   Json?
  error     String?
  attempts  Int         @default(0)
  createdAt DateTime    @default(now())
  updatedAt DateTime    @updatedAt
}

enum QueueStatus {
  PENDING
  RUNNING
  DONE
  FAILED
  SKIPPED
}

model AgentRun {
  id         String    @id @default(cuid())
  bot        String    // "scout", "writer", "pseo", etc.
  startedAt  DateTime  @default(now())
  finishedAt DateTime?
  created    Int       @default(0)
  updated    Int       @default(0)
  skipped    Int       @default(0)
  errors     Int       @default(0)
  notes      String?
}

model PriceSnapshot {
  id        String   @id @default(cuid())
  productId String
  price     Decimal  @db.Decimal(10, 2)
  at        DateTime @default(now())
  
  @@index([productId, at])
}

model KeywordTarget {
  id         String   @id @default(cuid())
  phrase     String   @unique
  locale     String   @default("en-US")
  volume     Int?
  difficulty Int?
  createdAt  DateTime @default(now())
}

model LandingPage {
  id        String   @id @default(cuid())
  slug      String   @unique
  type      PageType
  title     String
  metaTitle String
  metaDesc  String
  intro     String?
  blocks    Json     // Product IDs, text blocks, etc.
  status    String   @default("DRAFT")
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

enum PageType {
  PRODUCT
  COLLECTION
  PRICE_BAND
  COMPARE
  GUIDE
}

model PriceWatch {
  id        String   @id @default(cuid())
  productId String
  email     String
  threshold Decimal  @db.Decimal(10, 2)
  notified  Boolean  @default(false)
  createdAt DateTime @default(now())
  
  @@index([productId])
}

model CartLead {
  id        String   @id @default(cuid())
  email     String
  items     Json
  stage     Int      @default(0) // Recovery email stage (0,1,2)
  recovered Boolean  @default(false)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model Review {
  id        String   @id @default(cuid())
  productId String
  author    String
  rating    Int
  body      String
  published Boolean  @default(true)
  createdAt DateTime @default(now())
  
  @@index([productId])
}
```

---

## 🤖 The 6-Bot System (Prioritized by Impact)

### Bot 5: Merchant Sniper 🎯 (HIGHEST ROI - BUILD THIS FIRST)

**What It Does**: Puts your products in Google Shopping tab (free listings)

**Why This Matters Most**:
- When someone in Germany types "coach bag", your product appears in Shopping tab
- **This is 100x closer to your "automatic appearance" dream than SEO will ever be**
- Takes days to set up, not months
- Free (no ad spend)

**Requirements**:
1. Google Merchant Center account (free)
2. Verified domain
3. Product feed with GTINs/MPNs (use Coach style numbers)
4. Tax & shipping settings

**What The Bot Does**:
```typescript
// Generates /api/feed/google.xml every 6 hours
// Pushes updates on price changes
// Alerts you on disapprovals (missing GTINs, etc.)
```

**Timeline**: 1 day to build + 3-7 days for Google review

**Expected Result**: Products appear in Shopping tab for "coach [product name]" searches worldwide

---

### Bot 6: Closer (Email Recovery & Reviews) 🎯 (HIGHEST CONVERSION)

**What It Does**: Converts the traffic the other bots generate

**Features**:
1. **Cart Abandonment Recovery**
   - Email at 1h, 24h, 72h after cart abandonment
   - "Someone else is looking at this bag" urgency

2. **Price Drop Alerts**
   - Customer opts in: "notify me if under $X"
   - Auto-email when price drops

3. **Review Requests**
   - 7 days after delivery
   - Writes reviews back to `aggregateRating` in JSON-LD
   - Boosts CTR on search results

4. **Tawk.to Auto-Reply**
   - First-line answers for: sizing, authenticity, shipping, stock
   - Hands off complex queries to you

**Why Build This Early**: Without this, all the traffic from bots 1-5 is wasted

**Requirements**:
- Resend or SendGrid account
- Email templates
- Tawk.to API integration (optional)

**Timeline**: 1 day

---

### Bot 3 + 4: Product Scout + Catalog Writer (SCRAPER PIPELINE)

**What They Do**:
- **Bot 3 (Scout)**: Crawls coach.com, finds new products, adds to `ScrapeQueue`
- **Bot 4 (Writer)**: Processes queue, downloads images, rewrites copy, publishes as DRAFT

**How It Works**:
```
Coach.com Sitemap → Extract product URLs → Queue
Queue → Scrape product data → Rehost images → AI rewrite → DRAFT product
Manual review → Flip to LIVE → Indexable
```

**Critical Technical Decisions**:

#### Scraping Method
- **Playwright with realistic UA** (slower, blocks less)
- Rotate user agents
- 3-4 second delays between requests
- Residential proxy if blocked (costs $5-20/month)

#### Image Hosting
- Rehost on Cloudinary (you already have this)
- Coach.com images are standard for resellers
- **Merchant Center requires stable, public URLs** (not hotlinked)

#### Copy Rewriting
- Use LLM (Llama 3.3 70B via venice.ai or similar)
- Rewrite descriptions to avoid verbatim Coach copy
- Generate SEO-optimized meta titles/descriptions

#### Deduplication
- Hash: `sourceHash = SHA256(sku + name + color)`
- Unique constraint on `sourceHash`
- Skip if exists, update price if changed

**Timeline**: 2 days

**Legal Note**: Scraping for resale listings is standard practice. Rehosting product photos is standard. Direct copy-paste of descriptions is risky (rewrite with AI).

---

### Bot 1 + 2: Index Sniper + Index Pusher (pSEO SYSTEM)

**What They Do**:
- **Bot 1 (Sniper)**: Generates long-tail landing pages
- **Bot 2 (Pusher)**: Forces Google/Bing to crawl them fast

**Bot 1 Pages Generated** (examples):
```
/bag/coach-tabby-26-black                    → Product page
/c/coach-bags-under-200                      → Price band
/c/coach-tabby-black                         → Collection + color
/c/coach-crossbody-bags                      → Category
/c/coach-bags-brown                          → Color collection
```

**How Many Pages**: Start with 150/day cap, scale to 1000+ total

**Bot 2 Indexing Strategy**:
1. **Sitemap** → Split into `/sitemap-products.xml`, `/sitemap-collections.xml`
2. **Bing IndexNow** → Instant, free, no quota (200+ URLs/request)
3. **Google Indexing API** → Officially for jobs/livestreams, works for everything
4. **/llms.txt** → For ChatGPT/Perplexity/Claude to reference your products in AI answers

**robots.txt Additions**:
```
User-agent: GPTBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: *
Disallow: /*?sort=
Disallow: /*?page=
```

**Timeline**: 2 days

**Reality Check**: Takes 60-90 days to see meaningful organic traffic. Merchant Center (Bot 5) beats this for first 90 days.

---

## 🏗️ Implementation Order (Based on ROI)

### Phase 1: Security & Infrastructure (Day 1)
1. ✅ Add API authentication (`src/lib/agentAuth.ts`)
2. ✅ Update schema with new models
3. ✅ Run `npx prisma migrate dev --name agents`
4. ✅ Add `AGENT_API_KEY` and `BOT_KILL_SWITCH` to env
5. ✅ Build `/admin/agents` dashboard (view bot runs, errors)

### Phase 2: High-Impact Bots (Days 2-4)
**Day 2**: Bot 5 (Merchant Sniper)
- Build `/api/feed/google.xml` route
- Set up Google Merchant Center
- Submit feed for review

**Day 3**: Bot 6 (Closer)
- Cart abandonment emails
- Price drop alerts
- Review requests

**Day 4**: Bot 3 + 4 (Scraper Pipeline)
- Scout crawls coach.com
- Writer processes queue → DRAFT products

### Phase 3: SEO Scale (Days 5-7)
**Day 5-6**: Bot 1 (pSEO Page Generator)
- Generate landing pages for color/price/category combinations

**Day 7**: Bot 2 (Index Pusher)
- IndexNow integration
- Google Indexing API
- `/llms.txt` route

### Phase 4: Deploy & Monitor (Day 8+)
- Deploy worker to VPS (Hetzner CX22, $5/month)
- Set up systemd service
- Monitor with `/admin/agents` dashboard
- Gradual scale to 150 pages/day

---

## 🖥️ Infrastructure Requirements

### Vercel (Current)
- ✅ Your Next.js app (already deployed)
- ✅ API routes for products, orders, etc.
- ❌ **Cannot run bots** (60s function limit, 2 crons/day on Hobby)

### VPS Worker (New - Required)
- **Provider**: Hetzner CX22 ($5/month) or Fly.io
- **Stack**: Node.js + TypeScript
- **Scheduler**: node-cron (runs bots every X minutes)
- **Why**: Playwright needs 60s+, Vercel times out

```
Hetzner VPS ($5/month)
├── workers/
│   ├── bots/scout.ts       (every 20 min)
│   ├── bots/writer.ts      (every 5 min)
│   ├── bots/pseo.ts        (daily at 3am)
│   ├── bots/indexer.ts     (hourly)
│   ├── bots/merchant.ts    (every 6h)
│   └── bots/closer.ts      (hourly)
└── Shared Postgres (Neon) ← connects to same DB as Vercel
```

### Environment Variables Needed
```env
# Security
AGENT_API_KEY=generate_64_char_hex
BOT_KILL_SWITCH=0

# Database (same as Vercel)
DATABASE_URL=postgresql://...

# Cloudinary (you already have)
CLOUDINARY_CLOUD_NAME=ol5yhqvr
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# LLM for copy rewriting
LLM_BASE_URL=https://api.venice.ai/api/v1
LLM_API_KEY=
LLM_MODEL=llama-3.3-70b

# Scraping
COACH_BASE=https://www.coach.com
SCRAPE_DELAY_MS=3500
SCRAPE_MAX_PER_RUN=200
PROXY_URL= # Optional residential proxy

# Indexing
INDEXNOW_KEY= # Generate at bing.com/indexnow
GOOGLE_SERVICE_ACCOUNT_JSON= # For Indexing API
GOOGLE_MERCHANT_ID= # From Merchant Center

# Email (for Bot 6)
RESEND_API_KEY=
MAIL_FROM=orders@worldcoach.online

# Limits
MAX_NEW_PER_DAY=150
```

---

## 📊 Expected Outcomes (Realistic Timeline)

### Week 1 (Immediate)
- ✅ Security holes patched
- ✅ Bots 5 & 6 live
- ✅ Products in Google Merchant Center (pending review)
- ✅ Cart recovery emails working

### Weeks 2-4 (Early Results)
- 🎯 Google Merchant Center approved → Products in Shopping tab
- 📈 50-200 products scraped and published
- 📄 500+ pSEO pages generated and indexed
- 📧 Cart recovery converting 5-15% of abandonments

### Months 2-3 (Growth Phase)
- 📈 1,000+ products in catalog
- 🔍 Organic traffic from long-tail searches starts
- 🛒 Shopping tab impressions in thousands/month
- ⭐ Customer reviews accumulating

### Months 4-6 (Established)
- 🚀 10,000+ monthly organic impressions
- 🛍️ Shopping tab driving 20-40% of traffic
- 🤖 Fully automated: scout → writer → index → convert
- 💰 ROI positive from automation

### What WON'T Happen
- ❌ Won't rank #1 for "coach" or "coach bags" (coach.com owns this)
- ❌ Won't get 100k visitors in first month (takes 6+ months)
- ❌ Won't beat Amazon for "cheap coach bag" (they have 20 years authority)

### What WILL Happen
- ✅ Will rank for 1000+ specific product searches
- ✅ Will appear in Shopping tab for target products
- ✅ Will capture "coach + [specific need]" searches
- ✅ Will build sustainable, automated traffic

---

## 🛡️ Risk Mitigation

### Bot Safety Measures
1. **Kill Switch**: `BOT_KILL_SWITCH=1` stops all bots instantly
2. **Daily Limits**: Max 150 new pages/day (avoid Google spam filter)
3. **Draft-First**: All scraped products → DRAFT, manual review before LIVE
4. **Price Sanity**: Reject prices ±40% off last snapshot
5. **Nightly Backups**: DB dump before Bot 4 runs
6. **Error Logging**: All bot runs logged to `AgentRun` table

### Scraping Safety
1. **3.5s delay** between requests (avoid 429 blocks)
2. **User agent rotation** (look like real browser)
3. **Residential proxy** (optional, if blocked)
4. **200 req/run cap** (don't hammer coach.com)
5. **Respect robots.txt** (coach.com allows crawling)

### Legal Considerations
- ✅ Scraping product data for resale is standard
- ✅ Rehosting images is standard for resellers
- ✅ Rewriting descriptions avoids copyright issues
- ⚠️ Don't claim to BE Coach or misrepresent authenticity
- ⚠️ Use Coach style numbers as MPN (not fake GTINs)

---

## 💰 Cost Breakdown

### One-Time Setup
- Domain verification (Google Merchant): **Free**
- SSL certificate: **Free** (Vercel provides)
- Initial bot development: **Free** (DIY) or **$500-2000** (hire dev)

### Monthly Recurring
- **Hetzner VPS CX22**: $5/month
- **Cloudinary**: $0 (free tier) or $25/month
- **LLM API (Venice.ai)**: $0 (free tier) or $20/month
- **Residential Proxy** (optional): $0-20/month
- **Resend Email**: $0 (free tier 100/day) or $20/month
- **Total**: **$5-90/month** depending on scale

### ROI Calculation
- If 1 extra sale/week from automation = $400/month revenue
- Costs = $50/month
- Break-even at 1 sale every 2 weeks
- **Profitable after Month 2-3**

---

## 🚀 Ready to Build?

### Pre-Flight Checklist
- [ ] Understand this won't rank #1 for "coach" (long-tail only)
- [ ] Accept 3-6 month timeline for meaningful SEO traffic
- [ ] Have $5-50/month budget for infrastructure
- [ ] Have time to review DRAFT products before publishing
- [ ] Have Google Merchant Center account ready
- [ ] Have Cloudinary account with API keys
- [ ] Have email service account (Resend/SendGrid)

### Decision Points
1. **Do you want to proceed?** (Yes/No)
2. **Which bots to build first?** (Recommend: 5 → 6 → 3+4 → 1+2)
3. **Who will build?** (You/hire dev)
4. **Budget approved?** ($5-90/month)

---

## 📝 Next Steps If Proceeding

1. **I'll implement Phase 1** (Security + Schema) first
2. **You confirm** Google Merchant Center account ready
3. **I'll build Bot 5** (Merchant Sniper) for immediate Shopping tab visibility
4. **Then Bot 6** (Closer) for conversion optimization
5. **Finally Bots 3+4** (Scraper) and **1+2** (pSEO) for long-term scale

---

## ❓ Questions to Answer Before Starting

1. **Budget**: Are you okay with $5-50/month in infrastructure costs?
2. **Timeline**: Can you wait 3-6 months for meaningful SEO traffic?
3. **Manual Review**: Can you review 10-20 DRAFT products/day before publishing?
4. **Accounts Ready**: Do you have or can you create:
   - Google Merchant Center account
   - Cloudinary API keys
   - Email service account (Resend/SendGrid)
   - LLM API key (Venice.ai or similar)
5. **VPS Management**: Can you SSH into a VPS and run basic commands?

---

**Let me know if you want to proceed, and I'll start with Phase 1 (Security + Schema).**
