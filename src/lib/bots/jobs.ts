import { BotRunStatus, BotType, Prisma } from "@prisma/client";
import { prisma, hasDatabase } from "@/lib/prisma";
import { BOT_REGISTRY } from "@/lib/bots/registry";
import { runCatalogBot } from "@/lib/bots/catalog";
import { runMerchandisingBot } from "@/lib/bots/merchandising";
import { runPricingBot } from "@/lib/bots/pricing";
import { runOrderOpsBot } from "@/lib/bots/order-ops";

type JobOptions = { dryRun?: boolean; sourceUrl?: string };

function requireDatabase() {
  if (!hasDatabase()) throw new Error("DATABASE_URL is required to run a bot");
}

async function importJob(options: JobOptions) {
  const sourceUrl = options.sourceUrl || process.env.CATALOG_SOURCE_URL || "https://world.coach.com/pt";
  const response = await fetch(sourceUrl, { headers: { "user-agent": "Coach-Catalog-Bot/1.0" } });
  if (!response.ok) throw new Error(`Catalog source returned ${response.status}`);
  const html = await response.text();
  const links = [...html.matchAll(/href=["']([^"']*products\/[^"']+)["']/gi)].map((match) => match[1]);
  const uniqueLinks = [...new Set(links)].slice(0, 200);
  return {
    sourceUrl,
    discoveredProductLinks: uniqueLinks.length,
    note: "Import is staged for review; SKU mapping and image mirroring must complete before publishing.",
    dryRun: options.dryRun !== false,
  };
}

async function fulfilmentJob(options: JobOptions) {
  requireDatabase();
  const paid = await prisma.order.findMany({ where: { status: { in: ["CONFIRMED", "PROCESSING"] } }, include: { items: true }, take: 100 });
  return {
    orders: paid.map((order) => ({
      orderId: order.id,
      number: order.number,
      route: "REVIEW",
      options: ["BULK_STOCK", "DROPSHIP"],
      items: order.items.map((item) => ({ sku: item.sku, quantity: item.quantity })),
    })),
    action: "Prepare purchase drafts; supplier purchases require manual approval.",
    dryRun: options.dryRun !== false,
  };
}

async function merchandisingJob(options: JobOptions) {
  return runMerchandisingBot({ dryRun: options.dryRun !== false });
}

async function marginJob(options: JobOptions) {
  requireDatabase();
  const products = await prisma.product.findMany({ where: { status: "ACTIVE" }, take: 500 });
  const eurRate = Number(process.env.BOT_EUR_RATE || "1");
  const marginFloor = Number(process.env.BOT_MARGIN_FLOOR || "0");
  const proposed = products.map((product) => ({
    id: product.id,
    name: product.name,
    current: product.price.toNumber(),
    proposedEur: Number((product.price.toNumber() * eurRate).toFixed(2)),
    estimatedFees: Number((product.price.toNumber() * Number(process.env.BOT_FEE_RATE || "0")).toFixed(2)),
    estimatedShipping: Number(process.env.BOT_SHIPPING_COST || "0"),
    compareAtPrice: product.compareAtPrice?.toNumber() ?? null,
    blockedByMarginFloor: marginFloor > 0 && product.price.toNumber() < marginFloor,
  }));
  return { inspected: products.length, proposed: proposed.slice(0, 100), dryRun: options.dryRun !== false };
}

async function orderOpsJob(options: JobOptions) {
  return runOrderOpsBot({ dryRun: options.dryRun !== false });
}

async function catalogJob(options: JobOptions) {
  return runCatalogBot({ dryRun: options.dryRun !== false, sourceUrl: options.sourceUrl });
}

async function pricingJob(options: JobOptions) {
  return runPricingBot({ dryRun: options.dryRun !== false });
}

async function supportJob(options: JobOptions) {
  return { status: "stub", message: "Support Bot not yet implemented. See BOTS_IMPLEMENTATION_PLAN.md", dryRun: options.dryRun !== false };
}

async function parityJob(options: JobOptions) {
  return { status: "stub", message: "Parity/QA Bot not yet implemented. See BOTS_IMPLEMENTATION_PLAN.md", dryRun: options.dryRun !== false };
}

export async function executeBot(type: BotType, options: JobOptions = {}) {
  switch (type) {
    case BotType.CATALOG: return catalogJob(options);
    case BotType.MERCHANDISING: return merchandisingJob(options);
    case BotType.PRICING: return pricingJob(options);
    case BotType.ORDER_OPS: return orderOpsJob(options);
    case BotType.SUPPORT: return supportJob(options);
    case BotType.PARITY: return parityJob(options);
    case BotType.IMPORT: return importJob(options);
    case BotType.FULFILMENT: return fulfilmentJob(options);
    case BotType.MARGIN: return marginJob(options);
    default: throw new Error(`Unsupported bot: ${type}`);
  }
}

export async function runBot(runId: string, type: BotType, options: JobOptions = {}) {
  requireDatabase();
  await prisma.botRun.update({ data: { status: BotRunStatus.RUNNING, startedAt: new Date() }, where: { id: runId } });
  try {
    const details = await executeBot(type, options);
    const status = BOT_REGISTRY.find((bot) => bot.type === type)?.requiresApproval ? BotRunStatus.NEEDS_REVIEW : BotRunStatus.SUCCEEDED;
    return prisma.botRun.update({ data: { status, details: details as Prisma.InputJsonValue, summary: `${type} completed`, finishedAt: new Date() }, where: { id: runId } });
  } catch (error) {
    return prisma.botRun.update({ data: { status: BotRunStatus.FAILED, summary: error instanceof Error ? error.message : "Bot failed", finishedAt: new Date() }, where: { id: runId } });
  }
}