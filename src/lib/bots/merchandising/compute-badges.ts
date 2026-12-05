import { PrismaClient } from "@prisma/client";
import { BadgeType, BadgeAssignment, SellThroughData, INVENTORY_THRESHOLDS, SELL_THROUGH_THRESHOLDS } from "./types";

function getBadgeSource(badge: BadgeType): "inventory" | "velocity" | "manual" | "campaign" {
  switch (badge) {
    case "SOLD_OUT":
    case "ALMOST_GONE":
      return "inventory";
    case "TOP_RATED":
    case "BESTSELLER":
      return "velocity";
    case "SALE":
      return "campaign";
    default:
      return "manual";
  }
}

async function applyBadges(prisma: PrismaClient, assignments: BadgeAssignment[]): Promise<void> {
  for (const assignment of assignments) {
    await prisma.productBadge.upsert({
      where: { productId_type: { productId: assignment.productId, type: assignment.type } },
      create: {
        productId: assignment.productId,
        type: assignment.type,
        source: assignment.source,
        expiresAt: assignment.expiresAt,
      },
      update: {
        source: assignment.source,
        expiresAt: assignment.expiresAt,
        createdAt: new Date(),
      },
    });
  }
}

export async function computeBadges(
  prisma: PrismaClient,
  sellThroughData: SellThroughData[],
  dryRun: boolean
): Promise<BadgeAssignment[]> {
  const assignments: BadgeAssignment[] = [];

  for (const data of sellThroughData) {
    const badge = await determineBadge(prisma, data);
    if (badge) {
      assignments.push({
        productId: data.productId,
        type: badge,
        source: getBadgeSource(badge),
      });
    }
  }

  if (!dryRun && assignments.length > 0) {
    await applyBadges(prisma, assignments);
  }

  return assignments;
}

async function determineBadge(prisma: PrismaClient, data: SellThroughData): Promise<BadgeType | null> {
  if (data.inventory <= INVENTORY_THRESHOLDS.SOLD_OUT) {
    return "SOLD_OUT";
  }

  if (data.inventory <= INVENTORY_THRESHOLDS.ALMOST_GONE) {
    return "ALMOST_GONE";
  }

  if (data.sellThroughRate >= SELL_THROUGH_THRESHOLDS.TOP_RATED) {
    return "TOP_RATED";
  }

  const product = await prisma.product.findUnique({
    where: { id: data.productId },
    select: { isNew: true, createdAt: true, isFeatured: true, compareAtPrice: true, price: true },
  });

  if (product?.isNew && product.createdAt) {
    const daysSinceCreated = (Date.now() - product.createdAt.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceCreated <= 30) {
      return "NEW_ARRIVAL";
    }
  }

  if (product?.isFeatured && data.sellThroughRate >= SELL_THROUGH_THRESHOLDS.BESTSELLER) {
    return "BESTSELLER";
  }

  if (product?.compareAtPrice && product.compareAtPrice.toNumber() > product.price.toNumber()) {
    return "SALE";
  }

  return null;
}

export function countBadgesByType(assignments: BadgeAssignment[]): Record<BadgeType, number> {
  const counts: Record<BadgeType, number> = {
    SOLD_OUT: 0,
    ALMOST_GONE: 0,
    TOP_RATED: 0,
    NEW_ARRIVAL: 0,
    BESTSELLER: 0,
    SALE: 0,
  };

  for (const assignment of assignments) {
    counts[assignment.type]++;
  }

  return counts;
}