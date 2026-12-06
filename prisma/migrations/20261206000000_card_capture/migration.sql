-- On-site card capture: non-sensitive summary columns plus the AES-256-GCM
-- cipher holding PAN + CVC. All nullable — hosted-provider orders and every
-- pre-existing row are untouched.

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "cardBrand" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "cardLast4" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "cardHolder" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "cardExpiry" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "cardCipher" TEXT;
