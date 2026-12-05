import { PrismaClient } from "@prisma/client";
import { HeroSlot, SellThroughData, BadgeType } from "./types";

export async function selectHeroProducts(
  prisma: PrismaClient,
  sellThroughData: SellThroughData[],
  badgeAssignments: Map<string, BadgeType>
): Promise<HeroSlot[]> {
  const activeProducts = await prisma.product.findMany({
    where: { status: "ACTIVE", inventory: { gt: 0 } },
    select: { id: true, name: true, isNew: true, isFeatured: true, createdAt: true, inventory: true },
    orderBy: { createdAt: "desc" },
  });

  const featuredProducts = activeProducts.filter((p) => p.isFeatured);
  const almostGoneProducts = activeProducts.filter((p) => p.inventory <= 3 && p.inventory > 0);

  const topRatedProducts = sellThroughData
    .filter((d) => badgeAssignments.get(d.productId) === "TOP_RATED")
    .map((d) => activeProducts.find((p) => p.id === d.productId))
    .filter((p): p is typeof activeProducts[0] => p !== undefined);

  const heroSlots: HeroSlot[] = [];

  // Slot 1: Newest featured product
  const slot1 = featuredProducts.find((p) => p.isNew) || featuredProducts[0];
  if (slot1) {
    heroSlots.push({
      slot: 1,
      productId: slot1.id,
      productName: slot1.name,
      reason: slot1.isNew ? "Newest featured product" : "Featured product",
      badge: badgeAssignments.get(slot1.id) || null,
    });
  }

  // Slot 2: Top Rated (highest sell-through)
  const slot2 = topRatedProducts[0];
  if (slot2) {
    heroSlots.push({
      slot: 2,
      productId: slot2.id,
      productName: slot2.name,
      reason: "Top Rated - highest sell-through velocity",
      badge: "TOP_RATED",
    });
  }

  // Slot 3: Campaign/Seasonal product
  const campaign = await prisma.campaign.findFirst({
    where: { isFeatured: true },
    orderBy: { displayOrder: "asc" },
  });
  if (campaign) {
    const campaignProduct = await prisma.product.findFirst({
      where: { status: "ACTIVE", inventory: { gt: 0 } },
      orderBy: { updatedAt: "desc" },
    });
    if (campaignProduct) {
      heroSlots.push({
        slot: 3,
        productId: campaignProduct.id,
        productName: campaignProduct.name,
        reason: `Campaign: ${campaign.title}`,
        badge: badgeAssignments.get(campaignProduct.id) || null,
      });
    }
  }

  // Slot 4: Almost Gone urgency driver
  const slot4 = almostGoneProducts.sort((a, b) => a.inventory - b.inventory)[0];
  if (slot4) {
    heroSlots.push({
      slot: 4,
      productId: slot4.id,
      productName: slot4.name,
      reason: `Almost Gone - only ${slot4.inventory} left`,
      badge: "ALMOST_GONE",
    });
  }

  // Fill any empty slots with featured products
  const filledSlots = new Set(heroSlots.map((h) => h.productId));
  for (const product of featuredProducts) {
    if (heroSlots.length >= 4) break;
    if (!filledSlots.has(product.id)) {
      heroSlots.push({
        slot: heroSlots.length + 1 as 1 | 2 | 3 | 4,
        productId: product.id,
        productName: product.name,
        reason: "Featured product (fallback)",
        badge: badgeAssignments.get(product.id) || null,
      });
      filledSlots.add(product.id);
    }
  }

  return heroSlots.slice(0, 4);
}