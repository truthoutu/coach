# Type checking the workers

Two type-check targets, because this tree has two projects:

| command | what it covers | status |
| --- | --- | --- |
| `npx tsc --noEmit` (**repo root**) | the Next app (`src/`, `prisma/`) | **0 errors** — safe to gate on |
| `npm run typecheck` (**`workers/`**) | the bots and their libs | **27 known errors, all in two files** — see below |

`tsconfig.json` at the repo root deliberately **excludes `workers/`**, so a green
root `tsc` says nothing about the bots. `npm run build` in `workers/` compiles
them (it emits even with errors, but exits `2`); `npm run typecheck` is the gate.

## The exclude list

`workers/scripts/typecheck.mjs` declares these two files and how many errors each
is allowed to have. It runs `tsc` and then asserts:

- no errors **outside** the list → otherwise **FAIL**
- no file in the list has **more** errors than declared → otherwise **FAIL**
- a file with **fewer** errors than declared → **WARN** (lower the number)

The count is asserted in both directions on purpose. A constant "27 errors" is
alarm fatigue: nobody notices error 28. Making it a declaration means the number
is meaningful, and it can only move deliberately.

| file | known errors | cause |
| --- | --- | --- |
| `bots/warden.ts` | 12 | `botAlert`, `stockCheck`, `priceHistory` models; `Product.stockCheckFails`, `Product.lastStockCheck`, `Product.marketPrice` columns |
| `bots/amplifier.ts` | 15 | `pinterestPin` model; `Review.orderId`, `Review.status`, `Product.ratingAvg`/`ratingCount`, `images: { notEmpty: true }` |

## Why they are excluded rather than fixed

Bots 7 and 8 were written against the bots-7/8 schema, which lives in the *other*
tree (`coach/prisma/migrations/20261205000000_bots_7_8_warden_amplifier`) and was
never carried into this project. `prisma/schema.prisma` here is frozen and has
**no** `PinterestPin`, `BotAlert`, `StockCheck`, `PriceHistory`, no
`Product.stockCheckFails` / `lastStockCheck` / `marketPrice` /
`ratingAvg` / `ratingCount`, and no `Review.orderId` / `status`.

So these are not type-level typos to be cast away. The tables do not exist:
casting would make the code compile and still fail with `P2021` at runtime.

## They are also broken at runtime, not just in types

Excluding the files must not imply they work. Two facts worth knowing:

1. `limit()` is `limit(items, concurrency, fn)`, but both bots call
   `limit(2, 1000)` and then use the result as `limiter(fn)` / `limiter.flush()`.
   `limit(2, 1000)` resolves to `undefined`-ish immediately, so the first
   `limiter(...)` throws `TypeError: limiter is not a function`. The crons are
   armed and the `guard()` catches it, so they fail loudly-ish every 4h / hourly.
2. Even with `limit()` corrected, the first write to a missing table throws.

## Exit criteria — delete the list, then gate

Reconcile, then remove the entry. Either:

- **add the migration** (`PinterestPin`, `BotAlert`, `StockCheck`, the four
  `Product` columns, `Review.orderId`/`status`) and regenerate the client, then
  fix the remaining type errors; or
- **rewrite both bots against the frozen schema** — `PriceSnapshot` instead of
  `PriceHistory`, `Product.lastSyncedAt` instead of `lastStockCheck`,
  `Review.published` instead of `Review.status`, and no pin table at all.

Until then, do not add `tsc -p workers/tsconfig.json` to CI: it would fail on
purpose. Gate on `npm run typecheck` instead.
