import { db } from "../lib/db.js";
import { boot, logger } from "../lib/log.js";
import { env, killed, LIVE_STATUS } from "../lib/env.js";
import { isMain } from "../lib/limit.js";

// Before anything else: if this module dies on import, the AgentRun row it
// leaves behind is the only evidence that the bot ever started.
boot("merchant");

/**
 * Merchant — Google Merchant Center.
 *
 * This is the closest thing to the owner's fantasy ("someone types coach bag
 * and it comes up"): free Shopping listings, in days not months. The feed route
 * `/api/feed/google.xml` is the pull path; this bot is the push path, so a
 * price change lands in GMC the same hour instead of the next 6h pull.
 *
 * Disapprovals here are almost always GTIN-related for a reseller. The fix is a
 * real style number in `mpn`, not a fake GTIN.
 */

export async function runMerchant() {
  const log = logger("merchant");
  await log.start();

  try {
    if (killed()) {
      log.warn("kill switch on");
      return;
    }
    if (!env.googleSa || !env.merchantId) {
      log.warn("missing GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_MERCHANT_ID");
      return;
    }

    const { google } = await import("googleapis");
    const auth = new google.auth.GoogleAuth({
      credentials: JSON.parse(env.googleSa) as Record<string, unknown>,
      scopes: ["https://www.googleapis.com/auth/content"],
    });
    const content = google.content({ version: "v2.1", auth });

    const products = await db.product.findMany({
      where: { status: { in: [...LIVE_STATUS] }, inventory: { gt: 0 } },
      orderBy: { updatedAt: "desc" },
      take: 2000,
    });

    if (products.length === 0) {
      log.warn("no in-stock live products — GMC would disapprove everything");
      return;
    }

    for (const product of products) {
      const offerId = `online:${env.contentLanguage}:${env.targetCountry}:${product.sku ?? product.id}`;
      const image = product.images?.[0];
      if (!image) {
        log.counters.skipped += 1;
        continue;
      }

      try {
        await content.products.insert({
          merchantId: env.merchantId,
          requestBody: {
            offerId,
            title: product.name.slice(0, 150),
            description: (product.description ?? product.name).slice(0, 4900),
            link: `${env.publicBase}/bag/${product.slug}`,
            imageLink: image,
            additionalImageLinks: product.images.slice(1, 6),
            contentLanguage: env.contentLanguage,
            targetCountry: env.targetCountry,
            channel: "online",
            availability: "in stock",
            condition: "new",
            brand: product.brand ?? "Coach",
            gtin: product.gtin ?? undefined,
            mpn: product.sku ?? product.id,
            price: { value: Number(product.price).toFixed(2), currency: product.currency },
          },
        });
        log.counters.updated += 1;
      } catch (error) {
        const message = (error as Error).message;
        if (/duplicate|already exists/i.test(message)) {
          log.counters.skipped += 1;
        } else {
          log.error("insert failed", { offerId, message: message.slice(0, 200) });
        }
      }
    }

    // Report disapprovals instead of silently shipping a dead feed.
    try {
      const statuses = await content.productstatuses.list({
        merchantId: env.merchantId,
        maxResults: 100,
      });
      const resources = (statuses.data.resources ?? []) as {
        destinationStatuses?: { status?: string | null }[] | null;
      }[];
      const disapproved = resources.filter((resource) =>
        (resource.destinationStatuses ?? []).some((entry) => entry.status === "disapproved"),
      ).length;
      if (disapproved > 0) log.warn("disapproved listings", { disapproved });
    } catch (error) {
      log.warn("could not read product statuses", (error as Error).message);
    }

    log.info("merchant sync done", {
      updated: log.counters.updated,
      skipped: log.counters.skipped,
    });
  } catch (error) {
    log.error("merchant crashed", (error as Error).message);
    throw error;
  } finally {
    await log.finish();
  }
}

if (isMain()) {
  runMerchant()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
