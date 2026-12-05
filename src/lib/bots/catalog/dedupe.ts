import { PrismaClient } from "@prisma/client";
import { ScrapedProduct, PriceDriftFlag, CatalogBotResult } from "./types";
import { mapToProductCreateInput, mapToProductUpdateInput, mapToProductPriceUpdateInput } from "./mapper";

const PRICE_DRIFT_THRESHOLD = 0.02;

export async function upsertProduct(
  prisma: PrismaClient,
  product: ScrapedProduct,
  dryRun: boolean
): Promise<{ action: "created" | "updated" | "price-updated" | "skipped"; productId: string; driftFlag?: PriceDriftFlag }> {
  const existing = await prisma.product.findFirst({ where: { sku: product.sku } });

  if (!existing) {
    if (dryRun) return { action: "created", productId: `dry-run-${product.sku}` };
    const created = await prisma.product.create({ data: mapToProductCreateInput(product) });
    return { action: "created", productId: created.id };
  }

  const priceChanged = existing.price.toNumber() !== product.price;
  const driftPercent = existing.price.toNumber() > 0
    ? Math.abs(product.price - existing.price.toNumber()) / existing.price.toNumber()
    : 0;

  let driftFlag: PriceDriftFlag | undefined;

  if (priceChanged && driftPercent > PRICE_DRIFT_THRESHOLD) {
    driftFlag = {
      sku: product.sku,
      productId: existing.id,
      oldPrice: existing.price.toNumber(),
      newPrice: product.price,
      driftPercent,
      currency: product.currency,
      detectedAt: new Date(),
    };
  }

  const hasSignificantChanges = priceChanged || existing.images.length !== product.images.length ||
    existing.description !== product.description || existing.isNew !== product.isNew ||
    existing.isFeatured !== product.isFeatured;

  if (!hasSignificantChanges && !driftFlag) {
    return { action: "skipped", productId: existing.id };
  }

  if (dryRun) {
    return { action: priceChanged ? "price-updated" : "updated", productId: existing.id, driftFlag };
  }

  if (priceChanged || driftFlag) {
    await prisma.product.update({
      where: { id: existing.id },
      data: mapToProductPriceUpdateInput(product),
    });
    return { action: "price-updated", productId: existing.id, driftFlag };
  }

  await prisma.product.update({
    where: { id: existing.id },
    data: mapToProductUpdateInput(product),
  });
  return { action: "updated", productId: existing.id, driftFlag };
}

export async function runCatalogImport(
  prisma: PrismaClient,
  scrapedProducts: ScrapedProduct[],
  dryRun: boolean
): Promise<CatalogBotResult> {
  const result: CatalogBotResult = {
    productsProcessed: 0,
    productsCreated: 0,
    productsUpdated: 0,
    priceDriftFlags: [],
    errors: [],
    dryRun,
  };

  for (const product of scrapedProducts) {
    try {
      const upsertResult = await upsertProduct(prisma, product, dryRun);
      result.productsProcessed++;

      switch (upsertResult.action) {
        case "created": result.productsCreated++; break;
        case "updated":
        case "price-updated": result.productsUpdated++; break;
      }

      if (upsertResult.driftFlag) {
        result.priceDriftFlags.push(upsertResult.driftFlag);
      }
    } catch (error) {
      result.errors.push(`${product.sku}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return result;
}