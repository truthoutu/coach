import { db } from "../lib/db.js";
import { boot, logger } from "../lib/log.js";
import { env, killed, LIVE_STATUS } from "../lib/env.js";
import { isMain, sleep } from "../lib/limit.js";
import { canUpload, rehostImages } from "../lib/cloudinary.js";

// Before anything else: if this module dies on import, the AgentRun row it
// leaves behind is the only evidence that the bot ever started.
boot("mirror");

/**
 * Bot 9 — MIRROR (image custody).
 *
 * Every product photo is currently hot-linked from `coach.scene7.com`, Coach's
 * own Adobe Scene7 CDN. That is a borrowed asset with no contract behind it:
 * the day Coach rotates an asset path, retires a SKU, or adds a hot-link
 * referer rule, the photograph 404s and the product page loses its only image.
 * Google Merchant Center disapproves listings for exactly this, and a storefront
 * of blank squares cannot sell anything.
 *
 * The writer mirrors on *ingest*, but that only protects products imported
 * after Cloudinary credentials existed. Everything already in the catalogue
 * stays hot-linked forever, because nothing revisits it. This bot is that
 * revisitor: it finds products still pointing at an upstream CDN and moves
 * their images to our own Cloudinary account, then rewrites the row.
 *
 * Design rules, in order of importance:
 *   1. Never lose an image. A failed upload keeps the original URL — a
 *      hot-linked photo beats no photo.
 *   2. Never half-migrate a product. Images are only rewritten when *every*
 *      one of them uploaded, so a product cannot end up with two images on our
 *      CDN and two that will vanish.
 *   3. Never stampede. Small batches, a pause between uploads, and a hard cap
 *      per run, because Cloudinary rate-limits and the free tier is finite.
 *
 * Without Cloudinary credentials this bot does nothing but report how much of
 * the catalogue is still exposed, which is itself the useful signal.
 */

/** Hosts we do not control. A URL here can disappear without warning.
 *  Deliberately narrow: only the brand CDN we borrow from. Unsplash and our own
 *  `/home/*` assets are not custody risks, and treating them as such would make
 *  this bot rewrite URLs it has no business touching. */
const UPSTREAM_CDN = /(^|\.)scene7\.com$/i;

/** Our own bucket. Anything here is safe and must not be re-uploaded. */
const OURS = /res\.cloudinary\.com/i;

export function isHotlinked(url: string): boolean {
  return UPSTREAM_CDN.test(url) && !OURS.test(url);
}

/** Products whose first image still lives on an upstream CDN. */
async function findExposed(limit: number) {
  const rows = await db.product.findMany({
    where: { status: { in: [...LIVE_STATUS] } },
    select: { id: true, name: true, images: true },
    orderBy: { updatedAt: "asc" },
    // Over-fetch and filter in memory: Prisma cannot express "array element
    // matches this regex" portably, and the alternative is a raw query per run.
    take: limit * 6,
  });

  return rows.filter((row) => row.images.some(isHotlinked)).slice(0, limit);
}

export async function runMirror() {
  const log = logger("mirror");
  await log.start();
  let notes: string | undefined;

  try {
    if (killed()) {
      log.warn("kill switch on");
      return;
    }

    const exposed = await findExposed(env.mirrorMaxPerRun);
    log.info("hot-linked products found", { count: exposed.length });

    if (exposed.length === 0) {
      notes = "catalogue fully mirrored";
      log.info("nothing to mirror");
      return;
    }

    if (!canUpload()) {
      // Reporting the exposure is the whole value here. Silence would look
      // like success while 900 products quietly depend on someone else's CDN.
      notes = `${exposed.length} products still hot-linked — Cloudinary not configured`;
      log.warn("cloudinary not configured — cannot mirror", {
        exposed: exposed.length,
        hint: "set CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET",
      });
      log.counters.errors += 1;
      return;
    }

    for (const product of exposed) {
      const originals = product.images;
      const toMove = originals.filter(isHotlinked);

      try {
        const moved = await rehostImages(toMove);

        // Rule 2: all-or-nothing. `rehostImages` falls back to the original URL
        // on failure, so an unchanged value means that upload did not happen.
        const failed = moved.filter((url, i) => url === toMove[i]);
        if (failed.length > 0) {
          log.warn("skipping product — partial upload", {
            productId: product.id,
            failed: failed.length,
            of: toMove.length,
          });
          log.counters.errors += 1;
          continue;
        }

        // Rebuild the array in place so image order (hero first) is preserved.
        let cursor = 0;
        const next = originals.map((url) => (isHotlinked(url) ? moved[cursor++] : url));

        await db.product.update({
          where: { id: product.id },
          data: { images: next },
        });

        log.counters.updated += 1;
        log.info("mirrored", { productId: product.id, images: moved.length });
      } catch (error) {
        log.error("mirror failed", {
          productId: product.id,
          error: (error as Error).message,
        });
        log.counters.errors += 1;
      }

      // Rule 3: pace the uploads. Cloudinary throttles bursts, and a throttled
      // upload is a failed one, which rule 2 then turns into a skipped product.
      await sleep(env.mirrorDelayMs);
    }

    notes = `${log.counters.updated} products mirrored, ${log.counters.errors} errors`;
    log.info("mirror done", { updated: log.counters.updated, errors: log.counters.errors });
  } catch (error) {
    log.error("mirror crashed", (error as Error).message);
    throw error;
  } finally {
    await log.finish(notes);
  }
}

if (isMain()) {
  runMirror()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
