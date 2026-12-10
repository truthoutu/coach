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
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 45000,
      })
      .catch(() => [] as { slug: string; updatedAt: Date }[]);

    for (const product of products) {
      entries.push({
        // Product pages resolve at /product/[id], including slug lookups.
        loc: `${SITEMAP_BASE}/product/${encodeURIComponent(product.slug)}`,
        lastmod: product.updatedAt,
        changefreq: "weekly",
        priority: 0.8,
      });
    }
  }

  return new Response(buildUrlset(entries), { headers: XML_HEADERS });
}
