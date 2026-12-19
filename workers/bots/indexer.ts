import { db } from "../lib/db.js";
import { boot, logger } from "../lib/log.js";
import { env, killed, LIVE_STATUS } from "../lib/env.js";
import { isMain } from "../lib/limit.js";

// Before anything else: if this module dies on import, the AgentRun row it
// leaves behind is the only evidence that the bot ever started.
boot("indexer");

/**
 * Indexer — the Index Pusher.
 *
 * Takes what PSEO/Writer produced and forces the crawlers to look:
 *   • IndexNow → Bing, Yandex, Seznam, Naver. Instant, free, no quota drama.
 *   • Google Indexing API → officially job/broadcast only; in practice it
 *     accepts any URL. Enabled with GOOGLE_INDEXING_ENABLED=1 and a service
 *     account that has Owner on the Search Console property.
 *   • Sitemap HEAD so the CDN revalidates the doc the bots just changed.
 */

type Log = ReturnType<typeof logger>;

async function pingIndexNow(urls: string[], log: Log) {
  if (!env.indexNowKey) {
    log.warn("INDEXNOW_KEY not set — skipping");
    return;
  }

  const host = new URL(env.publicBase).host;
  try {
    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host,
        key: env.indexNowKey,
        keyLocation: `${env.publicBase}/${env.indexNowKey}.txt`,
        urlList: urls.slice(0, 10_000),
      }),
    });
    log.info("indexnow", { status: response.status, count: Math.min(urls.length, 10_000) });
  } catch (error) {
    log.warn("indexnow failed", (error as Error).message);
  }
}

async function pingGoogle(urls: string[], log: Log) {
  if (!env.indexingEnabled || !env.googleSa) {
    log.info("google indexing disabled");
    return;
  }

  try {
    const { GoogleAuth } = await import("google-auth-library");
    const auth = new GoogleAuth({
      credentials: JSON.parse(env.googleSa) as Record<string, unknown>,
      scopes: ["https://www.googleapis.com/auth/indexing"],
    });
    const client = await auth.getClient();

    for (const url of urls.slice(0, 200)) {
      try {
        const response = await client.request({
          url: "https://indexing.googleapis.com/v3/urlNotifications:publish",
          method: "POST",
          data: { url, type: "URL_UPDATED" },
        });
        log.info("google published", { url, status: response.status });
      } catch (error) {
        log.warn("google publish failed", { url, error: (error as Error).message });
      }
    }
  } catch (error) {
    log.warn("google indexing failed", (error as Error).message);
  }
}

export async function runIndexer() {
  const log = logger("indexer");
  await log.start();

  try {
    if (killed()) {
      log.warn("kill switch on");
      return;
    }

    // Delta window: anything touched in the last 90 minutes. The cron runs
    // hourly, so this overlaps just enough to survive a missed tick.
    // INDEXER_FULL=1 submits the whole live catalogue once (initial setup or
    // recovery after a long outage); normal scheduled runs stay incremental.
    const full = process.env.INDEXER_FULL === "1";
    const since = full
      ? new Date(0)
      : new Date(Date.now() - 90 * 60 * 1000);

    const [products, pages] = await Promise.all([
      db.product.findMany({
        where: { status: { in: [...LIVE_STATUS] }, updatedAt: { gte: since } },
        select: { slug: true },
        take: full ? 10_000 : 400,
      }),
      db.landingPage.findMany({
        where: { status: "LIVE", updatedAt: { gte: since } },
        select: { slug: true, type: true },
        take: full ? 10_000 : 400,
      }),
    ]);

    const urls = [
      ...products.map((product: { slug: string }) => `${env.publicBase}/bag/${product.slug}`),
      // Compare pages live at /compare/[pair]; everything else at /c/[slug].
      ...pages.map((page: { slug: string; type: string }) =>
        page.type === "COMPARE"
          ? `${env.publicBase}/compare/${page.slug}`
          : `${env.publicBase}/c/${page.slug}`,
      ),
    ];

    if (urls.length === 0) {
      log.info("nothing changed in the window");
      return;
    }

    await pingIndexNow(urls, log);
    await pingGoogle(urls, log);

    try {
      await fetch(`${env.publicBase}/sitemap.xml`, { method: "HEAD" });
      log.info("sitemap touched");
    } catch {
      // non-fatal
    }

    log.counters.updated = urls.length;
    log.info("indexer done", { urls: urls.length });
  } catch (error) {
    log.error("indexer crashed", (error as Error).message);
    throw error;
  } finally {
    await log.finish();
  }
}

if (isMain()) {
  runIndexer()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
