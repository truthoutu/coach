import { db } from "../lib/db.js";
import { boot, logger } from "../lib/log.js";
import { env, killed, LIVE_STATUS } from "../lib/env.js";
import { isMain, sleep } from "../lib/limit.js";
import { postToApp } from "../lib/fetch.js";

// Before anything else: if this module dies on import, the AgentRun row it
// leaves behind is the only evidence that the bot ever started.
boot("amplifier");
import Decimal from "decimal.js";

/**
 * Amplifier — Social proof + visual distribution. The two arms:
 *
 * 1. REVIEWS: Post-DELIVERED + 7 days, fire request through Closer's email lane.
 *    Approved reviews compute ratingAvg/ratingCount and emit AggregateRating +
 *    Review JSON-LD. Star ratings in SERP = 15–30% CTR lift.
 *
 * 2. PINS: For every product with 2+ images, generate three 3:4 (1000×1500)
 *    variants via Cloudinary transforms, drip 5–10/day to Pinterest API v5 into
 *    collection boards. Pinterest is a visual search engine; pins compound for
 *    years — the only channel that doesn't depend on Google granting authority.
 *
 * Run this hourly. It drip-feeds and throttles itself per config.
 */

async function requestReviews(log: ReturnType<typeof logger>) {
  /**
   * Find orders DELIVERED + 7 days ago that haven't had a review request yet.
   * This is a signal to Closer to email a review request.
   */
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const ordersReady = await db.order.findMany({
    where: {
      status: "DELIVERED",
      updatedAt: { lte: sevenDaysAgo },
    },
    include: { items: true },
    take: 20, // Batch size per run
  });

  log.info("review request batch", { count: ordersReady.length });

  for (const order of ordersReady) {
    // Check if reviews already exist for this order
    const existingReviews = await db.review.findMany({
      where: { orderId: order.id },
    });

    if (existingReviews.length > 0) {
      log.counters.skipped += 1;
      continue; // Already requested or submitted
    }

    // For each item in the order, create a Review row in PENDING state
    // Closer will email the customer a review form; they submit via API
    for (const item of order.items) {
      if (!item.productId) continue;

      try {
        await db.review.create({
          data: {
            productId: item.productId,
            orderId: order.id,
            author: order.customerName,
            email: order.email,
            rating: 0, // Placeholder; customer fills this in
            body: "", // Placeholder
            status: "PENDING", // Waiting for customer response
          },
        });
        log.counters.created += 1;
      } catch (error) {
        log.error("review creation failed", {
          orderId: order.id,
          productId: item.productId,
          error: (error as Error).message,
        });
        log.counters.errors += 1;
      }
    }
  }
}

async function generatePins(log: ReturnType<typeof logger>) {
  /**
   * Find products with 2+ images that don't have pins yet (or have fewer than 3).
   * Generate 3 variants per product: original, zoom on detail, lifestyle crop.
   * Drip 5–10/day based on AMP_MAX_PINS_PER_DAY config.
   */

  const targetCount = env.ampMaxPinsPerDay;

  // Count pins created today
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  let createdToday = await db.pinterestPin.count({
    where: { createdAt: { gte: todayStart } },
  });

  if (createdToday >= targetCount) {
    log.info("pin quota reached", { today: createdToday, target: targetCount });
    return;
  }

  const remaining = targetCount - createdToday;

  // Find products with images that need pins
  const productsToPinify = await db.product.findMany({
    where: {
      status: { in: [...LIVE_STATUS] },
      images: { isEmpty: false },
    },
    orderBy: { updatedAt: "desc" },
    take: Math.ceil(remaining / 3), // 3 pins per product
  });

  log.info("candidates for pinification", { count: productsToPinify.length });

  // One product at a time, 500ms apart — Pinterest rate-limits hard.

  for (const product of productsToPinify) {
    if (createdToday >= targetCount) break; // Stop if quota reached

    const pinsForProduct = await db.pinterestPin.count({
      where: { productId: product.id },
    });

    // Skip if already has 3+ pins
    if (pinsForProduct >= 3) {
      log.counters.skipped += 1;
      continue;
    }

    const imagesToPinify = product.images.slice(0, 3); // Up to 3 images
    const boards = Object.entries(env.pinterestBoardIds).filter(([, id]) => id);

    for (const image of imagesToPinify) {
      if (createdToday >= targetCount) break;
        try {
          // Generate Cloudinary transform URL for 1000×1500 (3:4 portrait)
          // Three variants: crop:fill, crop:thumb, crop:scale
          const variants = [
            {
              transform: "c_fill,w_1000,h_1500,g_auto",
              name: "default",
            },
            {
              transform: "c_thumb,w_1000,h_1500,g_face",
              name: "featured",
            },
            {
              transform: "c_scale,w_1000,h_1500",
              name: "fit",
            },
          ];

          for (const variant of variants) {
            if (createdToday >= targetCount) break;

            // Extract public_id from Cloudinary URL
            const publicId = image.split("/").pop()?.split(".")[0];
            if (!publicId) continue;

            const pinUrl = `https://res.cloudinary.com/${env.cloudName}/image/upload/${variant.transform}/${publicId}.jpg`;

            // Choose a random board from available boards
            const [boardName, boardId] = boards[Math.floor(Math.random() * boards.length)];

            try {
              await db.pinterestPin.create({
                data: {
                  productId: product.id,
                  imageUrl: pinUrl,
                  boardName: boardName || "general",
                  status: "DRAFT",
                },
              });
              log.counters.created += 1;
              createdToday += 1;
            } catch (error) {
              log.error("pin creation failed", {
                productId: product.id,
                error: (error as Error).message,
              });
              log.counters.errors += 1;
            }
          }
        } catch (error) {
          log.error("variant generation failed", {
            productId: product.id,
            image,
            error: (error as Error).message,
          });
          log.counters.errors += 1;
        }
      }

      await sleep(500);
    }
}

async function postPinsToPI(log: ReturnType<typeof logger>) {
  /**
   * Find DRAFT pins and post them to Pinterest API v5.
   * This requires PINTEREST_ACCESS_TOKEN in env.
   */

  if (!env.pinterestAccessToken) {
    log.info("pinterest disabled (no access token)");
    return;
  }

  const draftPins = await db.pinterestPin.findMany({
    where: { status: "DRAFT" },
    include: { product: true },
    take: 10, // Batch per run
  });

  log.info("draft pins to post", { count: draftPins.length });

  for (const pin of draftPins) {
    try {
      const response = await fetch("https://api.pinterest.com/v5/pins", {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.pinterestAccessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          title: pin.product?.name || "Coach Item",
          description: `${pin.product?.name} - Shop at ${env.publicBase}`,
          link: `${env.publicBase}/bag/${pin.product?.slug}`,
          media: { image_url: pin.imageUrl },
          board_id: env.pinterestBoardIds[pin.boardName as keyof typeof env.pinterestBoardIds],
        }),
      });

      if (!response.ok) {
        const error = await response.text();
        log.error("pinterest post failed", {
          pinId: pin.id,
          status: response.status,
          error: error.slice(0, 200),
        });
        await db.pinterestPin.update({
          where: { id: pin.id },
          data: { status: "FAILED" },
        });
        log.counters.errors += 1;
        continue;
      }

      const data = (await response.json()) as { id: string };

      await db.pinterestPin.update({
        where: { id: pin.id },
        data: {
          pinterestPinId: data.id,
          status: "POSTED",
          postedAt: new Date(),
        },
      });
      log.counters.updated += 1;
    } catch (error) {
      log.error("pin post exception", {
        pinId: pin.id,
        error: (error as Error).message,
      });
      log.counters.errors += 1;
    }
  }
}

async function updateRatingAggregates(log: ReturnType<typeof logger>) {
  /**
   * Find products with APPROVED reviews and compute ratingAvg/ratingCount.
   * This updates the Product model so JSON-LD schema can emit AggregateRating.
   */

  const productIds = (
    await db.review.findMany({
      where: { status: "APPROVED" },
      distinct: ["productId"],
      select: { productId: true },
    })
  ).map((r) => r.productId);

  log.info("products with approved reviews", { count: productIds.length });

  for (const productId of productIds) {
    const reviews = await db.review.findMany({
      where: { productId, status: "APPROVED" },
      select: { rating: true },
    });

    if (reviews.length === 0) continue;

    const avgRating =
      reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;

    try {
      await db.product.update({
        where: { id: productId },
        data: {
          ratingAvg: new Decimal(avgRating),
          ratingCount: reviews.length,
        },
      });
      log.counters.updated += 1;
    } catch (error) {
      log.error("rating aggregate failed", {
        productId,
        error: (error as Error).message,
      });
      log.counters.errors += 1;
    }
  }
}

export async function runAmplifier() {
  const log = logger("amplifier");
  await log.start();
  // Written once in `finally`; a second finish() would null the notes.
  let notes: string | undefined;

  try {
    if (killed()) {
      log.warn("kill switch on");
      notes = "kill switch on";
      return;
    }

    log.info("amplifier cycle");

    // Arm 1: Review requests (hourly, batch 20 orders)
    await requestReviews(log);

    // Arm 2: Pinterest pins (drip 5–10/day)
    await generatePins(log);
    await postPinsToPI(log);

    // Update rating aggregates for JSON-LD
    await updateRatingAggregates(log);

    log.info("amplifier complete", {
      created: log.counters.created,
      updated: log.counters.updated,
      skipped: log.counters.skipped,
      errors: log.counters.errors,
    });
    notes = `created ${log.counters.created}, updated ${log.counters.updated}`;
  } catch (error) {
    log.error("amplifier crashed", (error as Error).message);
    throw error;
  } finally {
    await log.finish(notes);
  }
}

if (isMain()) {
  runAmplifier()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
