# Coach agents — the six robots

Runs on a **VPS**, not on Vercel. Playwright needs a real Chromium and the crons
need a process that outlives a 60-second request.

```
bots/scout.ts     discovery  → ScrapeQueue            every 20 min
bots/writer.ts    queue      → Product (DRAFT)        every 5 min
bots/pseo.ts      products   → LandingPage (8 families) nightly 03:15
bots/indexer.ts   changes    → IndexNow + Google      hourly :40
bots/merchant.ts  products   → Google Merchant Center  every 6h
bots/closer.ts    carts      → email / reviews        hourly :10
```

`pseo` emits one `LandingPage` per intent, all rendered by two routes:

| Family | Slug shape | Rendered at |
|---|---|---|
| colour | `coach-bags-black` | `/c/[slug]` |
| collection | `coach-tabby` | `/c/[slug]` |
| collection × colour | `coach-tabby-black` | `/c/[slug]` |
| collection × size | `coach-tabby-26` | `/c/[slug]` |
| price band | `coach-bags-under-200` | `/c/[slug]` |
| category hub | `coach-totes` | `/c/[slug]` |
| size guide | `coach-tabby-size-guide` | `/c/[slug]` |
| comparison | `coach-tabby-26-vs-coach-brooklyn-28` | `/compare/[pair]` |

`MAX_NEW_PER_DAY` caps **new** slugs per day (existing pages are refreshed for
free). The sitemap is an index over four children, so a crawler only re-reads
the part that changed.

Producer → consumer is the whole design: **scout never writes a product**,
**writer never discovers a URL**, **pseo never invents inventory**. Each bot can
be killed or rewound without corrupting the others.

## Install

```bash
cd workers
npm install
npx playwright install --with-deps chromium   # ~250 MB, once
npx prisma generate                            # uses ../prisma/schema.prisma
cp .env.example .env                           # then fill it in
npm run build
```

## Run once (before you trust the crons)

```bash
npm run scout     # check scrapeQueue fills
npm run writer    # check products land as DRAFT
npm run pseo      # check /c/<slug> renders
npm run indexer   # check IndexNow returns 200/202
npm run merchant  # needs Merchant Center creds
npm run closer    # needs RESEND_API_KEY
```

## Run forever

```bash
sudo cp deploy/coach-workers.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now coach-workers
journalctl -u coach-workers -f
```

## The four gates that stop it wrecking the store

| Gate | Where | Effect |
|---|---|---|
| `Product.sourceHash @unique` | schema | the same bag cannot be imported twice |
| `PRICE_SANITY_PCT` (default 0.4) | `writer.ts` | a parse off by >40 % is clamped, not published |
| `status: "DRAFT"` | `writer.ts` | nothing goes live without a human or `PATCH /api/products` |
| `BOT_KILL_SWITCH=1` | `env.ts`, every bot | stops all six, checked before any work |

## Hard-won notes

- **coach.com answers 403 to plain `fetch`** (Akamai). `lib/fetch.ts` is for
  sitemaps and robots.txt; product pages go through `lib/browser.ts`.
- **Cloudinary must use real API key/secret** (signed uploads), not the unsigned
  preset. A 401 here shows up as "products with hotlinked scene7 images".
- **The review-request SQL assumes `"Order"` / `"OrderItem"` / `"Product"` /
  `"Review"`.** If the schema renames them, that loop logs a warning and skips —
  the other two loops keep working.
- **`AGENT_API_KEY` must match the Vercel env var** or every write is a 401.
