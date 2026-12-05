import { createHash } from "node:crypto";
import { db } from "../lib/db.js";
import { boot, logger } from "../lib/log.js";
import { env, killed } from "../lib/env.js";
import { isMain, sleep, startOfToday } from "../lib/limit.js";
import { fetchProductHtml } from "../lib/fetch.js";
import { rehostImages } from "../lib/cloudinary.js";
import { parseProductHtml, type Extracted } from "../lib/parse.js";
import { writeCopy } from "../lib/llm.js";
import { slugify } from "../lib/slug.js";

// First statement of the module, before the entrypoint check: if this bot dies
// on import (bad env, broken dependency, syntax) the row still exists with
// `finishedAt: null` and /admin/agents shows a run that never closed, instead
// of nothing at all.
boot("writer");

/**
 * Writer — publish half of the catalogue pair.
 *
 * Drains `ScrapeQueue` and produces `DRAFT` products. Four gates keep it from
 * wrecking the store:
 *   1. `sourceHash` unique  → the same bag can never be imported twice
 *   2. price sanity         → a parse that reads "2.25" instead of "225" is rejected
 *   3. images required      → a product with no picture is not a product
 *   4. DRAFT, never ACTIVE  → a human (or the PATCH gate) publishes
 */


/**
 * PDP url → product, or throws `FetchBlockedError` carrying the reason (403,
 * geo-shell, Markdown, no Product JSON-LD) so the caller can store it on the
 * queue row instead of guessing.
 */
async function extract(url: string): Promise<Extracted | null> {
  const parsed = parseProductHtml(await fetchProductHtml(url), url);
  await sleep(400);
  return parsed;
}

/**
 * Fresh drops get a thinner discount than stock that has been sitting in the
 * sitemap for a month: a $500 bag that landed yesterday does not need 20% off,
 * one from last season does. `scout` puts `lastmod` on the queue payload; when
 * it is missing (arrivals path) the flat `MARGIN_MULTIPLIER` applies.
 */
function multiplierFor(payload: unknown): number {
  const lastmod = (payload as { lastmod?: unknown } | null | undefined)?.lastmod;
  const stamp = typeof lastmod === "string" ? Date.parse(lastmod) : NaN;
  if (!Number.isFinite(stamp)) return env.marginMultiplier;
  const days = (Date.now() - stamp) / 86_400_000;
  return days <= env.marginFreshDays ? env.marginFresh : env.marginOld;
}

/**
 * A parse that is off by more than PRICE_SANITY_PCT from history is a bug, not
 * a sale. Clamp instead of publishing a 2-dollar handbag.
 */
function clampPrice(price: number, previous: number | null): number {
  if (!previous || previous <= 0) return price;
  const low = previous * (1 - env.priceSanityPct);
  const high = previous * (1 + env.priceSanityPct);
  if (price < low) return Math.round(low);
  if (price > high) return Math.round(high);
  return price;
}

/**
 * Which unique index a P2002 blamed. Postgres reports `target` as an array,
 * some adapters as a bare string, and a few drop it entirely — so "no target"
 * still means "a unique index fired", just not which one.
 */
function uniqueViolation(error: unknown): string[] | null {
  const e = error as { code?: string; meta?: { target?: unknown } };
  if (e?.code !== "P2002") return null;
  const target = e.meta?.target;
  if (Array.isArray(target)) return target.map(String);
  if (typeof target === "string") return [target];
  return [];
}

export async function runWriter() {
  const log = logger("writer");
  await log.start();
  // Set here, written once in `finally` — a second finish() would null the notes.
  let notes: string | undefined;

  try {
    if (killed()) {
      log.warn("kill switch on");
      notes = "kill switch on";
      return;
    }

    // A writer killed mid-job leaves its queue row in RUNNING, and nothing ever
    // selects RUNNING again — that URL would be lost with no failure recorded.
    // Anything running for a quarter of an hour belongs to a process that is
    // already gone.
    const revived = await db.scrapeQueue.updateMany({
      where: { status: "RUNNING", updatedAt: { lt: new Date(Date.now() - 15 * 60_000) } },
      data: { status: "PENDING" },
    });
    if (revived.count > 0) log.warn("re-queued abandoned jobs", { count: revived.count });

    const createdToday = await db.product.count({ where: { createdAt: { gte: startOfToday() } } });
    const budget = Math.max(0, env.maxNewPerDay - createdToday);
    if (budget === 0) {
      log.info("daily cap reached", { createdToday });
      notes = `daily cap reached (${createdToday}/${env.maxNewPerDay})`;
      return;
    }

    // FIFO by default, so a backlog eventually drains and nothing starves.
    // `WRITER_NEWEST_FIRST=1` flips it: after widening the scope from bags to the
    // whole assortment, the queue held ~120 old bag URLs in front of the fresh
    // footwear / wallet / ready-to-wear drops, and the storefront should fill in
    // the way coach.com is merchandised *today*. The old rows are not lost —
    // they simply go back to being the tail of the FIFO.
    const newestFirst = process.env.WRITER_NEWEST_FIRST === "1";
    const batch = await db.scrapeQueue.findMany({
      where: { status: "PENDING", attempts: { lt: 3 } },
      orderBy: { createdAt: newestFirst ? "desc" : "asc" },
      take: Math.min(env.writerMaxPerRun, budget),
    });

    if (batch.length === 0) {
      log.info("queue empty");
      notes = "queue empty";
      return;
    }

    for (const job of batch) {
      await db.scrapeQueue.update({ where: { id: job.id }, data: { status: "RUNNING" } });

      try {
        const data = await extract(job.sourceUrl);
        if (!data) {
          await db.scrapeQueue.update({
            where: { id: job.id },
            data: {
              status: "FAILED",
              attempts: { increment: 1 },
              error: "parse failed: no Product JSON-LD or no price",
            },
          });
          log.counters.errors += 1;
          continue;
        }

        const sourceHash = createHash("sha256")
          .update(`${data.sku ?? ""}|${data.name}|${data.color}`.toLowerCase())
          .digest("hex");

        // Coach's price is retail (compare-at). Ours is retail × margin, kept
        // to two decimals. Computed once, before any write, so the create and
        // the re-sync paths can never disagree.
        const retail = data.price;
        const multiplier = multiplierFor(job.payload);
        const price = Math.round(retail * multiplier * 100) / 100;

        const duplicate = await db.product.findUnique({ where: { sourceHash } });
        if (duplicate) {
          const next = clampPrice(price, Number(duplicate.price));
          await db.product.update({
            where: { id: duplicate.id },
            data: {
              price: next,
              compareAtPrice: retail,
              lastSyncedAt: new Date(),
              sourceUrl: job.sourceUrl,
            },
          });
          await db.priceSnapshot.create({ data: { productId: duplicate.id, price: next } });
          await db.scrapeQueue.update({ where: { id: job.id }, data: { status: "DONE" } });
          log.counters.updated += 1;
          continue;
        }

        const copy = await writeCopy({
          name: data.name,
          price,
          color: data.color,
          category: data.category,
          sourceDescription: data.description,
        });

        // scene7 URLs pass through untouched — that CDN answers 200 from this
        // box, only the storefront HTML is blocked. A Cloudinary copy is
        // substituted only when an upload actually succeeded, and this call is
        // awaited so the product is never written with a URL that 404s.
        const images = await rehostImages(data.images);
        if (images.length === 0) {
          await db.scrapeQueue.update({
            where: { id: job.id },
            data: { status: "FAILED", attempts: { increment: 1 }, error: "no images" },
          });
          log.counters.errors += 1;
          continue;
        }
        if (images.length < 2) log.warn("single image", { slug: data.sku ?? data.name });

        // Slug is `@unique`, and "is it free? then insert" is a check-then-act
        // race: two writers started in the same second both see nothing, both
        // insert, and the loser's product is thrown away as a failed job. (That
        // is not hypothetical — it is what the second supervisor exposed.) So
        // the database decides: try the insert, and on P2002 take the next
        // suffix. One query instead of the old lookahead-then-insert pair.
        const base = slugify(`${copy.title} ${data.sku ?? ""}`) || "product";
        let product: Awaited<ReturnType<typeof db.product.create>> | null = null;
        let raced = false;
        for (let attempt = 1; !product && !raced; attempt++) {
          const slug = attempt === 1 ? base : `${base}-${attempt}`;
          try {
            product = await db.product.create({
              data: {
                slug,
                name: copy.title.slice(0, 120),
                description: copy.description,
                price,
                compareAtPrice: retail,
                currency: "USD",
                category: data.category,
                images,
                sku: data.sku,
                brand: "Coach",
                sourceUrl: job.sourceUrl,
                sourceHash,
                status: "DRAFT",
                // A DRAFT with no stock reads as "Sold out" the second it is
                // published, and the add-to-cart button stays disabled. Coach gives
                // us no per-size stock we can trust, so imports arrive with a flat
                // number (IMPORT_INVENTORY) until warden has a real source.
                inventory: env.importInventory,
                isNew: true,
                agentId: "writer",
                lastSyncedAt: new Date(),
              },
            });
          } catch (error) {
            const target = uniqueViolation(error);
            if (!target) throw error;
            // The other writer won the same bag. That is the dedupe gate working,
            // not a failure — the product exists, so the queue row is done.
            if (target.includes("sourceHash")) {
              raced = true;
              break;
            }
            // A different bag with the same title and no SKU. Past ~24 units the
            // name is too generic to be useful as a slug, so fail loudly instead.
            if (attempt >= 24) throw error;
          }
        }

        if (raced) {
          await db.scrapeQueue.update({ where: { id: job.id }, data: { status: "DONE" } });
          log.counters.updated += 1;
          log.info("already imported by a parallel writer", { sku: data.sku, name: data.name });
          continue;
        }
        if (!product) continue;

        await db.priceSnapshot.create({ data: { productId: product.id, price } });
        await db.scrapeQueue.update({ where: { id: job.id }, data: { status: "DONE" } });
        log.counters.created += 1;
        log.info("draft created", { slug: product.slug, sku: data.sku });
      } catch (error) {
        await db.scrapeQueue.update({
          where: { id: job.id },
          data: {
            status: "FAILED",
            attempts: { increment: 1 },
            error: (error as Error).message.slice(0, 300),
          },
        });
        log.error("job failed", { url: job.sourceUrl, error: (error as Error).message });
      }
    }

    log.info("writer done", { created: log.counters.created, updated: log.counters.updated });
    notes = `created ${log.counters.created}, updated ${log.counters.updated}, errors ${log.counters.errors}`;
  } catch (error) {
    // Rethrown so the process exits non-zero: a crashed writer and a writer with
    // an empty queue must not both look like "exit 0, nothing happened".
    log.error("writer crashed", (error as Error).message);
    throw error;
  } finally {
    await log.finish(notes);
  }
}

if (isMain()) {
  runWriter()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}


