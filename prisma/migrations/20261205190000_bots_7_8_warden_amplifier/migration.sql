-- ══════════════════════════════════════════════════════════════════════════════
-- BOT 7 — WARDEN (catalog truth + price guard) and BOT 8 — AMPLIFIER
--
-- Written to be additive and re-runnable: the same file is used on databases
-- built by `migrate deploy` and on ones built with `db push`, and a partially
-- applied state must not need a reset.
-- ══════════════════════════════════════════════════════════════════════════════

-- ── Product: tracking columns the workers write to ───────────────────────────
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "lastStockCheck" TIMESTAMP(3);
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "stockCheckFails" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "marketPrice" DECIMAL(10,2);
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "marketPriceAt" TIMESTAMP(3);
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "ratingAvg" DECIMAL(3,2);
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "ratingCount" INTEGER NOT NULL DEFAULT 0;

-- ── StockCheck ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "StockCheck" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "status" INTEGER NOT NULL,
    "soldOutMarker" BOOLEAN NOT NULL DEFAULT false,
    "price" DECIMAL(10,2),
    "failCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockCheck_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "StockCheck_productId_idx" ON "StockCheck"("productId");
CREATE INDEX IF NOT EXISTS "StockCheck_createdAt_idx" ON "StockCheck"("createdAt");

DO $$ BEGIN
  ALTER TABLE "StockCheck" ADD CONSTRAINT "StockCheck_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── PriceHistory ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "PriceHistory" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "sourcePrice" DECIMAL(10,2),
    "driftPct" DECIMAL(5,2),
    "marketPrice" DECIMAL(10,2),
    "marketPriceSrc" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PriceHistory_productId_recordedAt_idx" ON "PriceHistory"("productId", "recordedAt");

DO $$ BEGIN
  ALTER TABLE "PriceHistory" ADD CONSTRAINT "PriceHistory_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── BotAlert ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "BotAlert" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "productId" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'WARN',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "readByAdmin" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BotAlert_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "BotAlert_productId_idx" ON "BotAlert"("productId");
CREATE INDEX IF NOT EXISTS "BotAlert_readByAdmin_createdAt_idx" ON "BotAlert"("readByAdmin", "createdAt");

-- ── PinterestPin ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "PinterestPin" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "boardName" TEXT NOT NULL,
    "pinterestPinId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "postedAt" TIMESTAMP(3),

    CONSTRAINT "PinterestPin_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PinterestPin_productId_boardName_idx" ON "PinterestPin"("productId", "boardName");
CREATE INDEX IF NOT EXISTS "PinterestPin_status_idx" ON "PinterestPin"("status");

DO $$ BEGIN
  ALTER TABLE "PinterestPin" ADD CONSTRAINT "PinterestPin_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Review: moderation columns replace the `published` boolean ───────────────
-- Only `status = 'APPROVED'` rows may feed the aggregateRating JSON-LD, so the
-- boolean and the status must never be able to disagree.
ALTER TABLE "Review" ADD COLUMN IF NOT EXISTS "orderId" TEXT;
ALTER TABLE "Review" ADD COLUMN IF NOT EXISTS "email" TEXT;
ALTER TABLE "Review" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "Review" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "Review" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'Review'
      AND column_name = 'published'
  ) THEN
    UPDATE "Review"
       SET "status" = CASE WHEN "published" THEN 'APPROVED' ELSE 'REJECTED' END;

    UPDATE "Review"
       SET "publishedAt" = "createdAt"
     WHERE "status" = 'APPROVED'
       AND "publishedAt" IS NULL;

    ALTER TABLE "Review" DROP COLUMN "published";
  END IF;
END $$;

DROP INDEX IF EXISTS "Review_productId_published_idx";
CREATE INDEX IF NOT EXISTS "Review_productId_status_idx" ON "Review"("productId", "status");
CREATE INDEX IF NOT EXISTS "Review_status_publishedAt_idx" ON "Review"("status", "publishedAt");

DO $$ BEGIN
  ALTER TABLE "Review" ADD CONSTRAINT "Review_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
