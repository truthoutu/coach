import { PrismaClient } from "@prisma/client";
import { MerchandisingBotOptions, MerchandisingBotResult } from "./types";
import { calculateSellThrough } from "./sell-through";
import { computeBadges, countBadgesByType } from "./compute-badges";
import { selectHeroProducts } from "./select-hero";
import { selectNewArrivals } from "./select-new-arrivals";

const prisma = new PrismaClient();

export async function runMerchandisingBot(options: MerchandisingBotOptions = {}): Promise<MerchandisingBotResult> {
  const dryRun = options.dryRun !== false;
  const lookbackDays = options.lookbackDays || 30;

  console.log(`[MerchandisingBot] Starting merchandising run (dryRun: ${dryRun}, lookback: ${lookbackDays}d)`);

  try {
    console.log("[MerchandisingBot] Calculating sell-through velocity...");
    const sellThroughData = await calculateSellThrough(prisma, lookbackDays);
    console.log(`[MerchandisingBot] Computed sell-through for ${sellThroughData.length} products`);

    console.log("[MerchandisingBot] Computing badge assignments...");
    const badgeAssignments = await computeBadges(prisma, sellThroughData, dryRun);
    const badgeCounts = countBadgesByType(badgeAssignments);
    console.log(`[MerchandisingBot] Assigned badges:`, badgeCounts);

    const badgeMap = new Map(badgeAssignments.map((b) => [b.productId, b.type]));

    console.log("[MerchandisingBot] Selecting hero products...");
    const heroSelection = await selectHeroProducts(prisma, sellThroughData, badgeMap);
    console.log(`[MerchandisingBot] Hero slots: ${heroSelection.length}`);

    console.log("[MerchandisingBot] Selecting new arrivals...");
    const newArrivals = await selectNewArrivals(prisma);
    console.log(`[MerchandisingBot] New arrivals: ${newArrivals.length}`);

    const result: MerchandisingBotResult = {
      productsInspected: sellThroughData.length,
      badgesAssigned: badgeCounts,
      heroSelection,
      newArrivals,
      dryRun,
    };

    console.log("[MerchandisingBot] Complete");
    return result;
  } finally {
    await prisma.$disconnect();
  }
}