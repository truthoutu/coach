import { db } from "../lib/db.js";
import { boot, logger } from "../lib/log.js";
import { env, killed } from "../lib/env.js";
import { isMain, sleep } from "../lib/limit.js";
import { fetchSitemap, fetchText } from "../lib/fetch.js";
import { categoryFor } from "../lib/parse.js";

// First statement, before the entrypoint check — see lib/log.ts `boot`.
boot("scout");

/**
 * Scout — discovery half of the catalogue pair.
 *
 * Its only output is `ScrapeQueue` rows. It never touches `Product`, so a bad
 * run can only ever produce a queue to throw away. Order of sources is
 * cheapest-first: sitemaps (static XML) → new arrivals pages (secondary, and
 * only when the sitemap produced nothing new).
 */

/** Coach style numbers: CY824, CDY80-B4MPL, CEN80. */
const STYLE_IN_URL = /\/(?:products\/)?[a-z0-9-]*\/?([A-Z]{2,3}\d{2,4}(?:-[A-Z0-9]{2,6})?)\.html$/;

/**
 * The product sitemap, by name.
 *
 * `/sitemap_index.xml` lists six children (`sitemap_0-product.xml`,
 * `sitemap_1-category.xml`, …). Filtering the *children* on a bag pattern
 * matched none of them and discovery returned zero; the index is used only to
 * resolve this one name to an absolute URL.
 */
const PRODUCT_SITEMAP = "sitemap_0-product.xml";

export function looksLikeProduct(url: string): boolean {
  if (!/\.html(\?.*)?$/.test(url)) return false;
  if (/\/shop\/|\/search\/|\/account|\/checkout|wishlist/i.test(url)) return false;
  return url.includes("/products/") || STYLE_IN_URL.test(url);
}

function normalise(url: string, base: string): string {
  try {
    const parsed = new URL(url, base);
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return "";
  }
}

/**
 * Department scope — the whole assortment, arranged the way coach.com arranges
 * its own site: Bags, Small Leather Goods, Footwear, Accessories,
 * Ready-To-Wear.
 *
 * Applied to the *product* URL, not to the child sitemap: coach.com publishes
 * one `sitemap_0-product.xml` with ~2,243 PDPs and no department split (~727
 * bags, 443 accessories, 316 ready-to-wear, 235 small leather goods, 226
 * footwear), so the only thing left to filter on is the product slug
 * (`/products/signature-bag-charm/1635.html`). Each department below is the
 * vocabulary Coach actually uses in its slugs.
 *
 * `SCOUT_PATH_FILTER` overrides the whole union (set it to `bag|tote` to go
 * back to bags only); `SCOUT_EXCLUDE` subtracts non-merch PDPs.
 */
const DEFAULT_PATH_FILTER = [
  // bags
  "bag|purse|tote|crossbody|hobo|satchel|clutch|backpack|bucket|swinger|tabby|dakota|brooklyn",
  // small leather goods
  "wallet|card-case|card-holder|money-clip|wristlet|small-leather|passport",
  // footwear
  "shoe|sneaker|loafer|boot|heel|sandal|mule|pump|slipper|slide|espadrille|oxford|derby|trainer|runner|citysole|footwear",
  // accessories
  "belt|scarf|hat|glove|jewel|bracelet|earring|necklace|sunglasses|watch|keychain|charm|sock|tie|hair",
  // ready-to-wear
  "dress|jacket|coat|sweater|shirt|skirt|trouser|denim|cardigan|hoodie|parka|blazer|trench|pullover|vest|pant|short|tee|jumpsuit|romper|legging",
].join("|");

const PATH_FILTER = new RegExp(process.env.SCOUT_PATH_FILTER ?? DEFAULT_PATH_FILTER, "i");

/**
 * The product sitemap also carries things that are not merchandise — leather
 * care, gift cards, monogramming. They parse fine and would import as $0-ish
 * junk, so they never reach the queue.
 */
const EXCLUDE_FILTER = new RegExp(
  process.env.SCOUT_EXCLUDE ??
    "leather-cleaner|moisturizer|product-care|care-kit|care-set|gift-card|giftcard|egift|gift-certificate|monogram|engraving|repair-service",
  "i",
);

/** Both gates every discovered URL has to clear before it is queued. */
function inScope(url: string): boolean {
  return looksLikeProduct(url) && PATH_FILTER.test(url) && !EXCLUDE_FILTER.test(url);
}

/** The five departments the storefront navigates, in merchandising order. */
const DEPARTMENTS = ["Bags", "Wallets", "Shoes", "Accessories", "Ready-To-Wear"] as const;

/**
 * Which department a product URL belongs to.
 *
 * `parse.ts` already classifies PDP *names* (that is what `writer` files the
 * product under), and a Coach slug is the name with hyphens — so the same
 * classifier is reused here rather than keeping a second, drifting copy.
 */
function departmentOf(url: string): (typeof DEPARTMENTS)[number] {
  const path = url.split("?")[0].replace(/\.html$/i, "");
  const parts = path.split("/").filter(Boolean);
  const slug = parts[parts.length - 2] ?? parts[parts.length - 1] ?? "";
  const category = categoryFor(slug.replace(/-/g, " "));
  return (DEPARTMENTS as readonly string[]).includes(category)
    ? (category as (typeof DEPARTMENTS)[number])
    : "Bags";
}

type Candidate = { url: string; lastmod: string | null };

/**
 * The product sitemap, read as `{url, lastmod}` pairs.
 *
 * `lastmod` is the only freshness signal Coach gives us, and the writer needs
 * it to decide the margin tier, so it travels with the URL instead of being
 * thrown away with the `<url>` wrapper.
 */
async function fromSitemaps(log: ReturnType<typeof logger>): Promise<Candidate[]> {
  const found = new Map<string, string | null>();

  let child = `${env.coachBase}/${PRODUCT_SITEMAP}`;
  try {
    const index = await fetchSitemap(`${env.coachBase}/sitemap_index.xml`);
    const locs = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => normalise(match[1], env.coachBase));
    const named = locs.find((url) => url.endsWith(PRODUCT_SITEMAP));
    log.info("sitemap index parsed", { children: locs.length, productSitemap: named ?? "fallback" });
    if (named) child = named;
  } catch (error) {
    log.warn("sitemap index unreachable — trying the product sitemap directly", {
      error: (error as Error).message,
    });
  }

  let xml: string;
  try {
    xml = await fetchSitemap(child);
  } catch (error) {
    log.warn("product sitemap unreachable", { child, error: (error as Error).message });
    return [];
  }

  for (const match of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const block = match[1];
    const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
    if (!loc) continue;
    const url = normalise(loc, env.coachBase);
    if (!url) continue;
    // Every department (inScope), not just bags.
    if (!inScope(url)) continue;
    const lastmod = block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? null;
    found.set(url, lastmod);
  }

  log.info("product sitemap parsed", { child, matched: found.size });

  // Newest first: the fresh drops are the ones worth a thinner margin and the
  // only ones that need to be looked at when the daily budget is small.
  return [...found.entries()]
    .map(([url, lastmod]) => ({ url, lastmod }))
    .sort((a, b) => (b.lastmod ?? "").localeCompare(a.lastmod ?? ""));
}

/**
 * Category pages, read through the fetch layer instead of a browser.
 *
 * The old version drove Playwright at four `/shop/...` pages, which answer 403
 * to this IP — four 45-second timeouts that could only ever return nothing.
 * Under `FETCH_EGRESS=jina` the same pages come back as HTML and the anchors
 * are already in the markup. Secondary source: the sitemap covers the catalogue,
 * this only catches what the sitemap is slow to publish.
 */
async function fromNewArrivals(log: ReturnType<typeof logger>): Promise<Candidate[]> {
  const paths = ["/shop/women/new-arrivals", "/shop/women/bags/view-all"];
  const found = new Map<string, string | null>();

  for (const path of paths) {
    try {
      const html = await fetchText(`${env.coachBase}${path}`, "html");
      for (const match of html.matchAll(/href=["']([^"']+\.html[^"']*)["']/gi)) {
        const url = normalise(match[1], env.coachBase);
        if (!url) continue;
        // Same department scope as the sitemap path, so arrivals cannot leak
        // care products or gift cards in.
        if (!inScope(url)) continue;
        found.set(url, null);
      }
      log.info("arrivals parsed", { path, total: found.size });
    } catch (error) {
      log.warn("arrivals failed", { path, error: (error as Error).message });
    }
    await sleep(1000);
  }

  return [...found.entries()].map(([url, lastmod]) => ({ url, lastmod }));
}

/**
 * URLs we already hold as products, or already queued — looked up in chunks so
 * a 2,200-URL sitemap does not build one enormous `IN (…)`.
 */
async function alreadyKnown(urls: string[]): Promise<Set<string>> {
  const skip = new Set<string>();
  for (let i = 0; i < urls.length; i += 400) {
    const slice = urls.slice(i, i + 400);
    const [known, queued] = await Promise.all([
      db.product.findMany({ where: { sourceUrl: { in: slice } }, select: { sourceUrl: true } }),
      db.scrapeQueue.findMany({ where: { sourceUrl: { in: slice } }, select: { sourceUrl: true } }),
    ]);
    for (const row of known) if (row.sourceUrl) skip.add(row.sourceUrl);
    for (const row of queued) skip.add(row.sourceUrl);
  }
  return skip;
}

export async function runScout() {
  const log = logger("scout");
  await log.start();
  // Held until `finally` closes the run: finishing twice would overwrite the
  // notes with null, and the reason a run found nothing is the interesting part.
  let notes: string | undefined;

  try {
    if (killed()) {
      log.warn("kill switch on");
      notes = "kill switch on";
      return;
    }

    const discovered = new Map<string, string | null>();
    // `SCOUT_ARRIVALS=0` skips the secondary source. It exists to catch drops the
    // sitemap is slow to publish, but coach.com's `/shop/...` pages come back
    // through Jina as an app shell with no `.html` anchors — so in practice it
    // returns nothing and costs two 120-second fetches (plus retries) per run.
    const arrivals = process.env.SCOUT_ARRIVALS === "0" ? [] : await fromNewArrivals(log);
    const candidates: Candidate[] = [...(await fromSitemaps(log)), ...arrivals];
    for (const candidate of candidates) {
      if (!discovered.has(candidate.url)) discovered.set(candidate.url, candidate.lastmod);
    }

    log.info("discovered", { count: discovered.size });
    if (discovered.size === 0) {
      notes = "nothing discovered — sitemap blocked or empty";
      return;
    }

    // Dedupe *before* the cap. Slicing first meant the same 200 oldest URLs —
    // all already imported — consumed the whole budget on every run, so new
    // bags queued after that window were never reached.
    const urls = [...discovered.keys()];
    const skip = await alreadyKnown(urls);

    // Department-balanced slice. `urls` is newest-first, and Coach's newest PDPs
    // are overwhelmingly bags: a plain `slice(0, 200)` queued 200 bags and no
    // footwear, so the catalogue could never be arranged the way coach.com
    // arranges its own site. Take up to `perDept` per department, then spend the
    // leftovers on whatever is still waiting.
    const perDept = Math.max(1, Math.floor(env.maxPerRun / DEPARTMENTS.length));
    const pools = new Map<string, Candidate[]>();
    for (const url of urls) {
      if (skip.has(url)) {
        log.counters.skipped += 1;
        continue;
      }
      const dept = departmentOf(url);
      const pool = pools.get(dept) ?? [];
      pool.push({ url, lastmod: discovered.get(url) ?? null });
      pools.set(dept, pool);
    }

    const fresh: Candidate[] = [];
    const chosen = new Set<string>();
    // Round-robin, one URL per department per pass. Choosing `slice(0, perDept)`
    // per department interleaves the *batch* but not its `createdAt` order, and
    // `writer` picks by `createdAt` — so it would still import forty bags, then
    // forty wallets. Interleaving here means either ordering yields a mix.
    for (let round = 0; round < perDept && fresh.length < env.maxPerRun; round += 1) {
      for (const dept of DEPARTMENTS) {
        if (fresh.length >= env.maxPerRun) break;
        const candidate = pools.get(dept)?.[round];
        if (!candidate) continue;
        fresh.push(candidate);
        chosen.add(candidate.url);
      }
    }
    for (const pool of pools.values()) {
      if (fresh.length >= env.maxPerRun) break;
      for (const candidate of pool) {
        if (fresh.length >= env.maxPerRun) break;
        if (chosen.has(candidate.url)) continue;
        fresh.push(candidate);
        chosen.add(candidate.url);
      }
    }

    const available = Object.fromEntries([...pools].map(([dept, pool]) => [dept, pool.length]));
    log.info("new candidates", { fresh: fresh.length, known: skip.size, available });

    for (const candidate of fresh) {
      // `lastmod` rides along so Writer can pick the margin tier without a
      // second request.
      const payload = candidate.lastmod ? { lastmod: candidate.lastmod } : {};
      try {
        await db.scrapeQueue.create({ data: { sourceUrl: candidate.url, payload } });
        log.counters.created += 1;
      } catch {
        // Unique violation: already queued. Give a failed job its remaining
        // retries instead of blacklisting the URL forever — the first run
        // under a blocked egress marked hundreds of rows FAILED.
        const existing = await db.scrapeQueue.findUnique({ where: { sourceUrl: candidate.url } });
        if (existing && existing.status === "FAILED" && existing.attempts < 3) {
          await db.scrapeQueue.update({
            where: { id: existing.id },
            data: { status: "PENDING", error: null, payload },
          });
          log.counters.updated += 1;
        } else {
          log.counters.skipped += 1;
        }
      }
    }

    log.info("queued", {
      created: log.counters.created,
      requeued: log.counters.updated,
      skipped: log.counters.skipped,
    });
    notes = `queued ${log.counters.created} new product URLs`;
  } catch (error) {
    // Rethrown so the process exits non-zero: a bot that crashes must not look
    // like a bot that had nothing to do.
    log.error("scout crashed", (error as Error).message);
    throw error;
  } finally {
    await log.finish(notes);
  }
}

if (isMain()) {
  runScout()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
