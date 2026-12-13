import { prisma, hasDatabase } from "@/lib/prisma";
import {
  SITEMAP_BASE,
  SITEMAP_LIVE_STATUS,
  XML_HEADERS,
  buildUrlset,
  type SitemapEntry,
} from "@/lib/sitemap";

/** /sitemap-products.xml — one URL per live product, keyword slugs only. */
export const revalidate = 1800;

export async function GET() {
  const entries: SitemapEntry[] = [];

  if (hasDatabase()) {
    const products = await prisma.product
      .findMany({
        where: { status: { in: [...SITEMAP_LIVE_STATUS] } },
        select: { id: true, slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 45000,
      })
      .catch(() => [] as { id: string; slug: string; updatedAt: Date }[]);

    for (const product of products) {
      // `/bag/<slug>` is the canonical product URL: `/product/[id]` now 308s
      // here. Submitting the cuid instead (as this route used to) told Google
      // to index a URL that carries no search term, while the slug URL — the
      // one that can actually rank — was never submitted at all.
      //
      // Products without a slug are skipped rather than falling back to the
      // cuid: a sitemap entry that redirects is a wasted crawl.
      if (!product.slug) continue;

      entries.push({
        loc: `${SITEMAP_BASE}/bag/${encodeURIComponent(product.slug)}`,
        lastmod: product.updatedAt,
        changefreq: "weekly",
        priority: 0.8,
      });
    }
  }

  return new Response(buildUrlset(entries), { headers: XML_HEADERS });
}
