import { PrismaClient } from "@prisma/client";
import { SellThroughData, LOOKBACK_DAYS } from "./types";

export async function calculateSellThrough(prisma: PrismaClient, lookbackDays: number = LOOKBACK_DAYS): Promise<SellThroughData[]> {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - lookbackDays);

  const orderItems = await prisma.orderItem.findMany({
    where: {
      order: {
        status: { in: ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"] },
        createdAt: { gte: cutoffDate },
      },
      productId: { not: null },
    },
    select: {
      productId: true,
      quantity: true,
      product: { select: { sku: true, name: true, inventory: true } },
    },
  });

  const soldByProduct = new Map<string, { soldQuantity: number; sku: string | null; name: string; inventory: number }>();

  for (const item of orderItems) {
    if (!item.productId) continue;
    const existing = soldByProduct.get(item.productId) || { soldQuantity: 0, sku: item.product?.sku || null, name: item.product?.name || "", inventory: item.product?.inventory || 0 };
    existing.soldQuantity += item.quantity;
    soldByProduct.set(item.productId, existing);
  }

  const allProducts = await prisma.product.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, sku: true, name: true, inventory: true },
  });

  const results: SellThroughData[] = [];

  for (const product of allProducts) {
    const soldData = soldByProduct.get(product.id) || { soldQuantity: 0, sku: product.sku, name: product.name, inventory: product.inventory };
    const totalAvailable = soldData.soldQuantity + product.inventory;
    const sellThroughRate = totalAvailable > 0 ? soldData.soldQuantity / totalAvailable : 0;

    results.push({
      productId: product.id,
      sku: product.sku,
      name: product.name,
      inventory: product.inventory,
      soldQuantity: soldData.soldQuantity,
      sellThroughRate,
    });
  }

  return results.sort((a, b) => b.sellThroughRate - a.sellThroughRate);
}