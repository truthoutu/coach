-- Coach storefront: card payments + EUR default currency for the PT storefront.

ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'CARD';

ALTER TABLE "Product" ALTER COLUMN "currency" SET DEFAULT 'EUR';
ALTER TABLE "Order" ALTER COLUMN "currency" SET DEFAULT 'EUR';
ALTER TABLE "OrderItem" ALTER COLUMN "currency" SET DEFAULT 'EUR';

-- Normalize the existing catalog to EUR so the PT storefront prices read in euros.
UPDATE "Product" SET "currency" = 'EUR' WHERE "currency" <> 'EUR';
