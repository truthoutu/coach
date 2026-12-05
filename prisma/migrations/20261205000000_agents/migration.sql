-- 20261205000000_agents
-- Agent + pSEO layer. Generated with:
--   npx prisma migrate diff --from-schema-datasource prisma/schema.prisma
--                           --to-schema-datamodel  prisma/schema.prisma --script
-- Then hand-trimmed to drop two non-essential statements:
--   * the PaymentMethod enum swap (APPLE_PAY now stays declared in schema.prisma)
--   * GiftCardSubmission.updatedAt DROP DEFAULT (kept, Prisma always supplies it)

-- CreateEnum
CREATE TYPE "BotType" AS ENUM ('CATALOG', 'MERCHANDISING', 'PRICING', 'ORDER_OPS', 'SUPPORT', 'PARITY', 'IMPORT', 'FULFILMENT', 'MARGIN');

-- CreateEnum
CREATE TYPE "BotRunStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'NEEDS_REVIEW', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BadgeType" AS ENUM ('SOLD_OUT', 'ALMOST_GONE', 'TOP_RATED', 'NEW_ARRIVAL', 'BESTSELLER', 'SALE');

-- CreateEnum
CREATE TYPE "QueueStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "PageType" AS ENUM ('PRODUCT', 'COLLECTION', 'PRICE_BAND', 'COMPARE', 'GUIDE');


-- AlterTable

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "agentId" TEXT,
ADD COLUMN     "brand" TEXT NOT NULL DEFAULT 'Coach',
ADD COLUMN     "gtin" TEXT,
ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "sourceHash" TEXT,
ADD COLUMN     "sourceUrl" TEXT;

-- CreateTable
CREATE TABLE "ProductBadge" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "type" "BadgeType" NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "ProductBadge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceCampaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "discountPct" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PriceCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductPriceCampaign" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "originalPrice" DECIMAL(10,2) NOT NULL,
    "salePrice" DECIMAL(10,2) NOT NULL,
    "compareAtPrice" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "ProductPriceCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BotRun" (
    "id" TEXT NOT NULL,
    "type" "BotType" NOT NULL,
    "status" "BotRunStatus" NOT NULL DEFAULT 'QUEUED',
    "trigger" TEXT NOT NULL,
    "summary" TEXT,
    "details" JSONB,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BotRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BotSetting" (
    "id" TEXT NOT NULL,
    "type" "BotType" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "schedule" TEXT,
    "config" JSONB,
    "lastRunAt" TIMESTAMP(3),
    "nextRunAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BotSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScrapeQueue" (
    "id" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "status" "QueueStatus" NOT NULL DEFAULT 'PENDING',
    "payload" JSONB,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScrapeQueue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL,
    "bot" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "created" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,

    CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KeywordTarget" (
    "id" TEXT NOT NULL,
    "phrase" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'en-US',
    "volume" INTEGER,
    "difficulty" INTEGER,
    "pageSlug" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KeywordTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LandingPage" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "type" "PageType" NOT NULL,
    "title" TEXT NOT NULL,
    "metaTitle" TEXT NOT NULL,
    "metaDesc" TEXT NOT NULL,
    "intro" TEXT,
    "blocks" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LandingPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceSnapshot" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceWatch" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "threshold" DECIMAL(10,2) NOT NULL,
    "notified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceWatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartLead" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "stage" INTEGER NOT NULL DEFAULT 0,
    "recovered" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductBadge_productId_type_key" ON "ProductBadge"("productId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "ProductPriceCampaign_campaignId_productId_key" ON "ProductPriceCampaign"("campaignId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "BotSetting_type_key" ON "BotSetting"("type");

-- CreateIndex
CREATE UNIQUE INDEX "ScrapeQueue_sourceUrl_key" ON "ScrapeQueue"("sourceUrl");

-- CreateIndex
CREATE INDEX "ScrapeQueue_status_createdAt_idx" ON "ScrapeQueue"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AgentRun_bot_startedAt_idx" ON "AgentRun"("bot", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "KeywordTarget_phrase_key" ON "KeywordTarget"("phrase");

-- CreateIndex
CREATE INDEX "KeywordTarget_locale_idx" ON "KeywordTarget"("locale");

-- CreateIndex
CREATE UNIQUE INDEX "LandingPage_slug_key" ON "LandingPage"("slug");

-- CreateIndex
CREATE INDEX "LandingPage_status_idx" ON "LandingPage"("status");

-- CreateIndex
CREATE INDEX "LandingPage_type_idx" ON "LandingPage"("type");

-- CreateIndex
CREATE INDEX "PriceSnapshot_productId_at_idx" ON "PriceSnapshot"("productId", "at");

-- CreateIndex
CREATE INDEX "PriceWatch_productId_idx" ON "PriceWatch"("productId");

-- CreateIndex
CREATE INDEX "PriceWatch_notified_idx" ON "PriceWatch"("notified");

-- CreateIndex
CREATE INDEX "CartLead_recovered_stage_updatedAt_idx" ON "CartLead"("recovered", "stage", "updatedAt");

-- CreateIndex
CREATE INDEX "Review_productId_published_idx" ON "Review"("productId", "published");

-- CreateIndex
CREATE UNIQUE INDEX "Product_sourceHash_key" ON "Product"("sourceHash");

-- CreateIndex
CREATE INDEX "Product_sku_idx" ON "Product"("sku");

-- CreateIndex
CREATE INDEX "Product_status_idx" ON "Product"("status");

-- CreateIndex
CREATE INDEX "Product_sourceUrl_idx" ON "Product"("sourceUrl");

-- AddForeignKey
ALTER TABLE "ProductBadge" ADD CONSTRAINT "ProductBadge_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductPriceCampaign" ADD CONSTRAINT "ProductPriceCampaign_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "PriceCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductPriceCampaign" ADD CONSTRAINT "ProductPriceCampaign_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceSnapshot" ADD CONSTRAINT "PriceSnapshot_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

