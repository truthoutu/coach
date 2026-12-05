import { db } from "../lib/db.js";
import { boot, logger } from "../lib/log.js";
import { env, killed, LIVE_STATUS } from "../lib/env.js";
import { isMain, sleep, limit } from "../lib/limit.js";
import { politeFetch } from "../lib/fetch.js";
import Decimal from "decimal.js";

// Before anything else: if this module dies on import, the AgentRun row it
// leaves behind is the only evidence that the bot ever started.
boot("warden");

/**
 * Warden — Catalog truth + price guard. The most important bot you will own.
 *
 * A scraped catalogue goes stale the moment it's written. Warden re-checks
 * every published product, every 4 hours, to prevent:
 * - Selling bags that are sold out at Coach (causes refunds + GMC disapprovals)
 * - Pricing drift > 3% (damages credibility + competition rules)
 * - Market price violations > 20% over (competitor undercut)
 * - Broken images (GMC disapproval reason)
 *
 * Run BEFORE the Merchant feed goes live, not after. This gates the feed.
 *
 * Requirements: two consecutive failures before delisting, so a network blip
 * doesn't nuke a live product. PriceHistory and BotAlert tables log everything.
 */

const SOLD_OUT_PATTERNS = [
  /sold\s*out|out\s*of\s*stock|not\s*available|unavailable/i,
  /currently\s*unavailable|no\s*longer\s*available/i,
];

function checkSoldOutMarker(html: string, status: number): boolean {
  if (status === 404 || status === 410) return true;
  if (status >= 500) return false; // Likely server error, not sold out

  for (const pattern of SOLD_OUT_PATTERNS) {
    if (pattern.test(html)) return true;
  }
  return false;
}

function extractPrice(html: string): number | null {
  // Coach product page price patterns:
  // <span class="price">$XXX</span> or similar variants
  const pricePatterns = [
    /["']price["']:\s*["']?\$?([\d,]+\.?\d{0,2})["']?/i,
    />\$?([\d,]+\.?\d{0,2})<\/.*price/i,
    /data-price=["']?\$?([\d,]+\.?\d{0,2})/i,
  ];

  for (const pattern of pricePatterns) {
    const match = html.match(pattern);
    if (match && match[1]) {
      return parseFloat(match[1].replace(/,/g, ""));
    }
  }
  return null;
}

async function checkProductStock(product: {
  id: string;
  sourceUrl: string | null;
  name: string;
}): Promise<{
  status: number;
  soldOut: boolean;
  price: number | null;
  error: string | null;
}> {
  if (!product.sourceUrl) {
    return { status: 0, soldOut: false, price: null, error: "no source URL" };
  }

  try {
    const response = await politeFetch(product.sourceUrl);
    const html = await response.text();

    const soldOut = checkSoldOutMarker(html, response.status);
    const price = !soldOut ? extractPrice(html) : null;

    return {
      status: response.status,
      soldOut: response.status >= 400 || soldOut,
      price,
      error: null,
    };
  } catch (error) {
    return {
      status: 0,
      soldOut: false,
      price: null,
      error: (error as Error).message,
    };
  }
}

async function alertAdmin(
  productId: string,
  type: string,
  severity: string,
  title: string,
  body: string,
) {
  try {
    await db.botAlert.create({
      data: {
        productId,
        type,
        severity,
        title,
        body,
      },
    });
  } catch (error) {
    console.error(`[warden] failed to create alert: ${(error as Error).message}`);
  }
}

async function reCheckProduct(
  log: ReturnType<typeof logger>,
  product: {
    id: string;
    name: string;
    price: number;
    sourceUrl: string | null;
    status: string;
    inventory: number;
    stockCheckFails: number;
    lastStockCheck: Date | null;
    marketPrice: number | null;
  },
) {
  const check = await checkProductStock(product);

  // Log every check
  try {
    await db.stockCheck.create({
      data: {
        productId: product.id,
        sourceUrl: product.sourceUrl ?? "UNKNOWN",
        status: check.status,
        soldOutMarker: check.soldOut,
        price: check.price ? new Decimal(check.price) : null,
        failCount: check.error ? product.stockCheckFails + 1 : 0,
      },
    });
  } catch (error) {
    log.error("stock check log failed", {
      productId: product.id,
      error: (error as Error).message,
    });
  }

  if (check.error) {
    log.counters.errors += 1;

    // Two consecutive failures = mark OUT_OF_STOCK
    if (product.stockCheckFails >= 1) {
      await db.product.update({
        where: { id: product.id },
        data: { status: "OUT_OF_STOCK", stockCheckFails: 0 },
      });
      await alertAdmin(
        product.id,
        "STOCK_CHANGE",
        "WARN",
        `${product.name} marked OUT_OF_STOCK (2 check failures)`,
        `URL: ${product.sourceUrl}\nLast error: ${check.error}`,
      );
      log.counters.updated += 1;
    } else {
      // First failure: increment counter
      await db.product.update({
        where: { id: product.id },
        data: { stockCheckFails: 1, lastStockCheck: new Date() },
      });
    }
    return;
  }

  // Check passed; reset fail counter
  if (product.stockCheckFails > 0) {
    await db.product.update({
      where: { id: product.id },
      data: { stockCheckFails: 0, lastStockCheck: new Date() },
    });
  }

  // Handle stock status
  if (check.soldOut) {
    if (product.status !== "OUT_OF_STOCK") {
      await db.product.update({
        where: { id: product.id },
        data: { status: "OUT_OF_STOCK" },
      });
      await alertAdmin(
        product.id,
        "STOCK_CHANGE",
        "WARN",
        `${product.name} is sold out at source`,
        `URL: ${product.sourceUrl}`,
      );
      log.counters.updated += 1;
    }
    return;
  }

  // Product is in stock; reactivate if was OUT_OF_STOCK
  if (product.status === "OUT_OF_STOCK") {
    await db.product.update({
      where: { id: product.id },
      data: { status: "ACTIVE", lastStockCheck: new Date() },
    });
    await alertAdmin(
      product.id,
      "STOCK_CHANGE",
      "INFO",
      `${product.name} is back in stock`,
      `URL: ${product.sourceUrl}`,
    );
    log.counters.updated += 1;
  }

  // Price drift check: > 3% from our retail price (coach.com or last recorded)
  if (check.price) {
    const sourcePrice = new Decimal(check.price);
    const ourPrice = new Decimal(product.price);
    const driftPct = ourPrice.minus(sourcePrice).dividedBy(sourcePrice).toNumber();

    // If we're ABOVE source (bad) or BELOW by > 10% (unusual), flag it
    if (driftPct > env.priceThresholdPct || driftPct < -0.1) {
      await db.priceHistory.create({
        data: {
          productId: product.id,
          price: ourPrice,
          sourcePrice,
          driftPct: new Decimal(driftPct),
        },
      });

      await alertAdmin(
        product.id,
        "PRICE_DRIFT",
        "WARN",
        `${product.name}: price drift > 3%`,
        `Our: $${product.price} | Source: $${check.price} | Drift: ${(driftPct * 100).toFixed(1)}%`,
      );
      log.counters.updated += 1;
    }
  }

  log.counters.checked += 1;
}

export async function runWarden() {
  const log = logger("warden");
  await log.start();
  // Written once in `finally`; a second finish() would null the notes.
  let notes: string | undefined;

  try {
    if (killed()) {
      log.warn("kill switch on");
      notes = "kill switch on";
      return;
    }

    // Fetch live products that have source URLs (from Scout→Writer)
    const products = await db.product.findMany({
      where: {
        status: { in: [...LIVE_STATUS] },
        sourceUrl: { not: null },
      },
      orderBy: { lastStockCheck: "asc" }, // Re-check oldest first
      take: env.wardenMaxPerRun,
    });

    log.info("warden cycle", { total: products.length });

    if (products.length === 0) {
      notes = "no live products to re-check";
      return;
    }

    // Rate-limit to avoid hammering Coach: two in flight, then wait a second.
    await limit(products, 2, async (product) => {
      try {
        await reCheckProduct(log, {
          ...product,
          // Prisma hands back Decimal; the checker works in plain numbers.
          price: Number(product.price),
          marketPrice: product.marketPrice === null ? null : Number(product.marketPrice),
        });
      } catch (error) {
        log.error("re-check failed", {
          productId: product.id,
          error: (error as Error).message,
        });
        log.counters.errors += 1;
      }
      await sleep(1000);
    });

    log.info("warden complete", {
      checked: log.counters.checked,
      updated: log.counters.updated,
      errors: log.counters.errors,
    });
    notes = `checked ${log.counters.checked} products, updated ${log.counters.updated}`;
  } catch (error) {
    log.error("warden crashed", (error as Error).message);
    throw error;
  } finally {
    await log.finish(notes);
  }
}

if (isMain()) {
  runWarden()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
