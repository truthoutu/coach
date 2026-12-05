import { PrismaClient } from "@prisma/client";
import { PricingBotOptions, PricingBotResult } from "./types";
import { fetchEurRate } from "./fx";
import { calculatePrice, checkMarginViolation } from "./margin";
import { evaluateCampaigns, ensureBlackFridayCampaign } from "./campaigns";

export async function runPricingBot(options: PricingBotOptions = {}): Promise<PricingBotResult> {
  const dryRun = options.dryRun !== false;
  const prisma = new PrismaClient();

  console.log(`[PricingBot] Starting pricing run (dryRun: ${dryRun})`);

  const result: PricingBotResult = {
    productsProcessed: 0,
    pricesUpdated: 0,
    campaignsActivated: 0,
    campaignsDeactivated: 0,
    marginViolations: [],
    dryRun,
  };

  try {
    const eurRate = await fetchEurRate();
    console.log(`[PricingBot] EUR rate: ${eurRate}`);

    const marginFloor = parseFloat(process.env.BOT_MARGIN_FLOOR || String(DEFAULT_MARGIN_FLOOR));
    const shippingCost = parseFloat(process.env.BOT_SHIPPING_COST || String(DEFAULT_SHIPPING_COST));

    console.log("[PricingBot] Fetching active products...");
    const products = await prisma.product.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, sku: true, name: true, price: true, compareAtPrice: true, currency: true, category: true },
    });

    console.log(`[PricingBot] Processing ${products.length} products...`);

    for (const product of products) {
      const basePrice = product.price.toNumber();
      const compareAtPrice = product.compareAtPrice?.toNumber() ?? null;
      const currency = product.currency;

      const calculation = calculatePrice({
        basePrice,
        currency,
        eurRate,
        marginFloor,
        shippingCost,
        cost: basePrice / (1 + marginFloor),
        compareAtPrice,
      });

      calculation.productId = product.id;

      const violation = checkMarginViolation(calculation);
      if (violation) {
        violation.sku = product.sku;
        violation.name = product.name;
        result.marginViolations.push(violation);
      }

      result.productsProcessed++;

      if (!dryRun && (calculation.finalPrice !== basePrice || calculation.blockedByMarginFloor)) {
        await prisma.product.update({
          where: { id: product.id },
          data: { price: calculation.finalPrice },
        });
        result.pricesUpdated++;
      }
    }

    console.log("[PricingBot] Evaluating campaigns...");
    await ensureBlackFridayCampaign(prisma, dryRun);
    const campaignEvaluations = await evaluateCampaigns(prisma, dryRun);

    for (const campaignEval of campaignEvaluations) {
      if (campaignEval.action === "activate") result.campaignsActivated++;
      if (campaignEval.action === "deactivate") result.campaignsDeactivated++;
    }

    console.log(`[PricingBot] Complete: ${result.productsProcessed} processed, ${result.pricesUpdated} updated, ${result.marginViolations.length} margin violations`);
    return result;
  } finally {
    await prisma.$disconnect();
  }
}

const DEFAULT_MARGIN_FLOOR = 0.4;
const DEFAULT_SHIPPING_COST = 15;