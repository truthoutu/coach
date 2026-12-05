import { PrismaClient, Prisma, PriceCampaign, ProductPriceCampaign } from "@prisma/client";
import { CampaignEvaluation } from "./types";

type CampaignWithProducts = PriceCampaign & { products: (ProductPriceCampaign & { product: { id: string; price: Prisma.Decimal } })[] };

export async function evaluateCampaigns(prisma: PrismaClient, dryRun: boolean): Promise<CampaignEvaluation[]> {
  const now = new Date();
  const evaluations: CampaignEvaluation[] = [];

  const campaigns = await prisma.priceCampaign.findMany({
    include: { products: { include: { product: true } } },
  });

  for (const campaign of campaigns) {
    const shouldBeActive = campaign.startDate <= now && campaign.endDate >= now;
    const currentlyActive = campaign.isActive;

    if (shouldBeActive && !currentlyActive) {
      evaluations.push({
        campaignId: campaign.id,
        campaignName: campaign.name,
        action: "activate",
        eligibleProducts: campaign.products.length,
      });

      if (!dryRun) {
        await prisma.priceCampaign.update({
          where: { id: campaign.id },
          data: { isActive: true },
        });
        await activateCampaignPrices(prisma, campaign);
      }
    } else if (!shouldBeActive && currentlyActive) {
      evaluations.push({
        campaignId: campaign.id,
        campaignName: campaign.name,
        action: "deactivate",
        eligibleProducts: campaign.products.length,
      });

      if (!dryRun) {
        await prisma.priceCampaign.update({
          where: { id: campaign.id },
          data: { isActive: false },
        });
        await deactivateCampaignPrices(prisma, campaign);
      }
    } else {
      evaluations.push({
        campaignId: campaign.id,
        campaignName: campaign.name,
        action: "none",
        eligibleProducts: campaign.products.length,
      });
    }
  }

  return evaluations;
}

async function activateCampaignPrices(prisma: PrismaClient, campaign: CampaignWithProducts): Promise<void> {
  for (const pc of campaign.products) {
    await prisma.product.update({
      where: { id: pc.productId },
      data: {
        price: pc.salePrice,
        compareAtPrice: pc.compareAtPrice,
      },
    });
  }
}

async function deactivateCampaignPrices(prisma: PrismaClient, campaign: CampaignWithProducts): Promise<void> {
  for (const pc of campaign.products) {
    await prisma.product.update({
      where: { id: pc.productId },
      data: {
        price: pc.originalPrice,
        compareAtPrice: pc.originalPrice,
      },
    });
  }
}

export async function ensureBlackFridayCampaign(prisma: PrismaClient, dryRun: boolean): Promise<void> {
  const bfStart = process.env.BF_START_DATE ? new Date(process.env.BF_START_DATE) : new Date("2026-11-24");
  const bfEnd = process.env.BF_END_DATE ? new Date(process.env.BF_END_DATE) : new Date("2026-11-30T23:59:59");
  const discountPct = parseInt(process.env.BF_DISCOUNT_PCT || "20", 10);

  const existing = await prisma.priceCampaign.findFirst({
    where: { name: { contains: "Black Friday" } },
    include: { products: true },
  });

  if (existing) {
    if (existing.startDate.getTime() !== bfStart.getTime() || existing.endDate.getTime() !== bfEnd.getTime()) {
      if (!dryRun) {
        await prisma.priceCampaign.update({
          where: { id: existing.id },
          data: { startDate: bfStart, endDate: bfEnd, discountPct },
        });
      }
    }
    return;
  }

  const bagProducts = await prisma.product.findMany({
    where: { category: "Bags", status: "ACTIVE", inventory: { gt: 0 } },
    select: { id: true, price: true },
  });

  if (!dryRun && bagProducts.length > 0) {
    const campaign = await prisma.priceCampaign.create({
      data: {
        name: "Black Friday 2026",
        description: "20% off select bag styles. Code: BLACKFRIDAY",
        discountPct,
        startDate: bfStart,
        endDate: bfEnd,
        isActive: false,
        products: {
          create: bagProducts.map((p) => ({
            productId: p.id,
            originalPrice: p.price,
            salePrice: new Prisma.Decimal(Number(p.price.toNumber() * (1 - discountPct / 100)).toFixed(2)),
            compareAtPrice: p.price,
          })),
        },
      },
    });
    console.log(`[PricingBot] Created Black Friday campaign: ${campaign.id}`);
  }
}