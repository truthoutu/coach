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

## What gets scraped: the whole assortment, arranged like coach.com

coach.com publishes **one** product sitemap (`sitemap_0-product.xml`, ~2,243
PDPs) with no department split, so the scope has to be decided on the product
slug. The default is the union of Coach's own merchandising tree — the same five
departments the storefront navigates:

| Department | Slug vocabulary | Storefront page |
|---|---|---|
| Bags | `bag`, `tote`, `crossbody`, `hobo`, `satchel`, `clutch`, `backpack` | `/category/women-bags` |
| Small leather goods | `wallet`, `card-case`, `wristlet`, `money-clip` | `/category/women-leather-goods` |
| Footwear | `shoe`, `sneaker`, `loafer`, `boot`, `sandal`, `slide` | `/category/women-shoes` |
| Accessories | `belt`, `scarf`, `sunglasses`, `necklace`, `chain-strap` | `/category/women-accessories` |
| Ready-to-wear | `dress`, `coat`, `jacket`, `sweater`, `shirt`, `denim` | `/category/women-ready-to-wear` |

That is 1,941 of the 2,243 sitemap URLs (bags alone were 680).

Each run queues a **balanced** slice — up to `SCRAPE_MAX_PER_RUN / 5` per
department, then leftovers — because the sitemap's newest-first order is
overwhelmingly bags: a plain 200-URL cap queued 200 bags and no footwear at all.

- `SCOUT_PATH_FILTER` replaces the whole union — `bag|tote` gets you back to
  bags only.
- `SCOUT_EXCLUDE` drops the non-merch PDPs that share the sitemap: leather care,
  gift cards, monogramming.
- `SCOUT_ARRIVALS=0` skips the secondary `/shop/...` arrivals source. Those
  pages come back through Jina as an app shell with no `.html` anchors, so they
  cost ~4 minutes of retries per run and return nothing.
- `WRITER_MAX_PER_RUN` (default 40) is the per-run batch, always clamped by what
  is left of `MAX_NEW_PER_DAY` (default 300).

`writer` files each product under the same names the storefront filters on:
`Bags`, `Wallets`, `Shoes`, `Accessories`, `Ready-To-Wear`. Those strings are a
contract with `buildWhere()` in
`src/app/(storefront)/category/[slug]/page.tsx` — change one without the other
and that department page silently returns nothing.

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

### On Windows, where there is no systemd

Nothing on the host schedules the bots, so a single `npm run writer` drains one
batch (at most `WRITER_MAX_PER_RUN`, default 40) and exits — the queue then sits
still until somebody runs it again. That is the whole reason the catalogue
stopped at 206 rows while `ScrapeQueue` still held hundreds of PENDING URLs.

`scripts/writer-loop.cmd` restarts the writer until the queue is empty or the
daily budget runs out, and echoes the exit code so a crash is visible:

```bat
cd workers
start "" /min scripts\writer-loop.cmd > ..\.writer.log 2>&1
```

Run two or three of them in parallel if you want the catalogue to fill faster:
the writer marks a row `RUNNING` before it fetches, so two processes never take
the same URL. `BOT_KILL_SWITCH=1` stops the next job.

### The writer's process can die between jobs

If it exits after one product with no `writer crashed` line, run
`node --trace-uncaught` (or `NODE_OPTIONS=--trace-uncaught npx tsx bots/writer.ts`)
— the supervisor above makes that harmless either way, because abandoned
`RUNNING` rows are re-queued at the top of the next run.

## The four gates that stop it wrecking the store

| Gate | Where | Effect |
|---|---|---|
| `Product.sourceHash @unique` | schema | the same bag cannot be imported twice |
| `Product.slug @unique` | schema + `writer.ts` | a slug collision (P2002) is retried with `-2`, `-3`, … instead of failing the job; a `sourceHash` collision means another writer won the same bag, so the queue row is marked DONE |
| `PRICE_SANITY_PCT` (default 0.4) | `writer.ts` | a parse off by >40 % is clamped, not published |
| `status: "DRAFT"` | `writer.ts` | nothing goes live without a human or `PATCH /api/products` |
| `IMPORT_INVENTORY` (default 25) | `writer.ts` | stock an imported row starts with; `0` leaves it unsellable |
| `BOT_KILL_SWITCH=1` | `env.ts`, every bot | stops all six, checked before any work |

## Publishing a DRAFT → live

`DRAFT` is not visible to shoppers *or* to `/admin` unless the dashboard asks for
it. Three ways out:

0. **`scripts/publish-drafts.ts`**, the one that works even when the deployed
   `/admin` is an older build with no publish controls:

   ```bash
   cd workers
   DB_CONNECTION_LIMIT=1 npx tsx scripts/publish-drafts.ts
   ```

   It publishes every `DRAFT` that has stock and prints the new `ACTIVE` total.
1. **`/admin` → Products → `Drafts` → `Publish n drafts`.** The status pills
   (`Everything` / `Live` / `Drafts`) drive `GET /api/products?status=…`, and the
   publish button issues one batch `PATCH`.
2. **By hand**, from the app root:

   ```powershell
   $key = (Select-String -Path .env -Pattern '^AGENT_API_KEY=(.*)$').Matches.Groups[1].Value
   $ids = (Invoke-RestMethod "http://localhost:3000/api/products?status=DRAFT" -Headers @{'x-agent-key'=$key}).id
   Invoke-RestMethod "http://localhost:3000/api/products" -Method Patch `
     -Headers @{'x-agent-key'=$key; 'Content-Type'='application/json'} `
     -Body (@{ ids = @($ids); status = 'ACTIVE' } | ConvertTo-Json -Compress)
   ```

Two things break a freshly published row in a way that looks like "nothing
imported":

- **`inventory = 0`** → the card renders a `Sold out` badge and the PDP disables
  add-to-cart. That is why `IMPORT_INVENTORY` exists.
- **Images hot-linked from `coach.scene7.com`** are refused by `next/image`
  unless the host is listed in `next.config.ts` → `images.remotePatterns`, and
  the refusal is a render-time throw, i.e. a 500 on the whole category page.

## DRAFT rows: real output, and how to tell

`Product` has **no** `isTest` / `isSeeded` column and the schema is frozen, so
test residue can only be separated by convention. The convention, if anything
ever writes a fixture product:

- `slug` starts with `test-`
- `agentId` is `test`

Check with `npx tsx scripts/inspect-db.ts` (it prints the DRAFT count and the
latest products).

State as of 2026-12-05: the 15 `DRAFT` rows are **real output, not residue**.
Every one carries `agentId = "writer"`, a live `coach.com/products/…` source
URL and a real SKU, and they were written inside a single writer session
(10:57 → 13:42). Nothing there needs marking.

## Connection pool: what was audited, and what changed

The original failure was "pool exhaustion" while each bot looked fine on its own.
Two different bugs were hiding behind that one message.

**1. Boot concurrency (fixed).** The scheduler imports all eight bots, so eight
`AgentRun` inserts fired at once. `lib/log.ts` now issues them through a single
chain, so the import-time burst never holds more than one connection. That fixes
boot — it does not fix steady state.

**2. A connection held across an I/O await inside a transaction.** This is the
classic way to exhaust a pool with traffic that looks light, so it was audited
directly:

- `workers/` has **no `$transaction` at all** — nothing in the crons holds a
  connection across an `await` on an HTTP or LLM call.
- The two `$transaction` calls in this tree are DB-only: `src/lib/checkout/store.ts`
  (`saveOrder`) and the gift-card retry route. No `fetch`/LLM call happens inside
  either. (The third grep hit is the older `coach/` tree.)

So the remaining risk is concurrency, not long-held transactions. Levers:

- **`WORKERS_DATABASE_URL`** (opt-in) points the eight bots at Neon's pooled
  host while `DATABASE_URL` stays direct for the app and for `prisma migrate`
  (migrations need a session that can run DDL, and the frozen schema has no
  `directUrl` to separate the two). `lib/db.ts` warns at boot when the resolved
  URL is a direct `.neon.tech` host, and names the pooled hostname to use.
  Verified against this database: the pooled host serves both raw and
  parameterised queries (no `pgbouncer=true` needed, Prisma negotiates it).
- **`DB_CONNECTION_LIMIT`** (opt-in) sets `connection_limit` on the worker
  client. Unset means Prisma's cpu-derived default (≈9 on 4 vCPU) shared by
  eight bots.
- `pool_timeout` is a *wait*, not a size. It was raised to 20s, and Prisma's
  `P2024` now logs a distinct `[db] ALARM` instead of being reported as a cold
  start.

`.env` now sets `WORKERS_DATABASE_URL` to the **pooled** host, so eight bots share
one multiplexed endpoint while `DATABASE_URL` stays direct for migrations and the
app. The boot log says which one is in use:

```
[db] pool connect_timeout=10s pool_timeout=20s connection_limit=… from WORKERS_DATABASE_URL
```

If it says `from DATABASE_URL` and follows with the "uses the direct Neon
endpoint" warning, the variable is missing or commented out. The pooler was once
written off as dead here ("TCP refused") — it was not: the host resolves to the
same three AWS IPs as the direct one and accepts 5432 as soon as this machine's
DNS cache is clean (see the `ipconfig /flushdns` note below).

Verified end to end on 2026-12-05 against the real database: eight `boot()` calls
retire 8/8, a simulated killed-predecessor row is swept to `boot-swept`, and no
open rows are left behind.

## Hard-won notes

- **The bot host's ISP answers `r.jina.ai` with AAAA records only.** Node then
  dials IPv6, finds no route, and `fetch` fails with a bare `TypeError: fetch
  failed`; Writer reported it as "jina unreachable", every job went to FAILED and
  the catalogue silently stopped growing. `lib/fetch.ts` now falls back to a
  Cloudflare DoH IPv4 lookup for the Jina connection only, which also took a PDP
  fetch from 40–90 s down to ~4 s.
- **`ipconfig /flushdns` before blaming the bots.** This host's resolver served
  `r.jina.ai` and the Neon endpoint with **AAAA records only** for a while — no A
  record at all, while 1.1.1.1 returned IPv4 normally. Node dialled IPv6, found no
  route, and every `fetch` failed as a bare `TypeError: fetch failed`; Prisma said
  `Can't reach database server`. Flushing the DNS cache restored both. If it comes
  back, point the adapter at 1.1.1.1 rather than chasing the bots: a dead pooler
  endpoint and a dead Jina were the same stale cache.
- **The cause was an iPhone personal hotspot.** The active adapter (`Wi-Fi` →
  gateway `172.20.10.1`) is an iOS hotspot, whose DNS proxy intermittently answers
  AAAA-only while the hotspot carries no IPv6 route. That produced *both* symptoms
  — and a `flushdns` only held for minutes. Permanent fix on this box:

  ```powershell
  Set-DnsClientServerAddress -InterfaceAlias 'Wi-Fi' -ServerAddresses 1.1.1.1,8.8.8.8
  Clear-DnsClientCache
  ```

  Undo with `Set-DnsClientServerAddress -InterfaceAlias 'Wi-Fi' -ResetServerAddresses`.
  Both Neon endpoints and `r.jina.ai` return A records immediately after this.
- **coach.com answers 403 to plain `fetch`** (Akamai). `lib/fetch.ts` is for
  sitemaps and robots.txt; product pages go through `lib/browser.ts`.
- **Cloudinary must use real API key/secret** (signed uploads), not the unsigned
  preset. A 401 here shows up as "products with hotlinked scene7 images".
- **The review-request SQL assumes `"Order"` / `"OrderItem"` / `"Product"` /
  `"Review"`.** If the schema renames them, that loop logs a warning and skips —
  the other two loops keep working.
- **`AGENT_API_KEY` must match the Vercel env var** or every write is a 401.
