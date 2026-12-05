import { prisma, hasDatabase } from "@/lib/prisma";
import { SITEMAP_BASE, XML_HEADERS, buildUrlset, type SitemapEntry } from "@/lib/sitemap";

/**
 * /sitemap-compare.xml — /compare/[a]-vs-[b] pages.
 *
 * Only pairs the PSEO bot actually published are listed. That is deliberate:
 * the compare route will happily resolve any two live products, but letting
 * every possible pair into the sitemap would hand Google an N² URL space and
 * burn the crawl budget the rest of the site needs.
 */
export const revalidate = 3600;

export async function GET() {
  const entries: SitemapEntry[] = [];

  if (hasDatabase()) {
    const pages = await prisma.landingPage
      .findMany({
        where: { status: "LIVE", type: "COMPARE" },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 5000,
      })
      .catch(() => [] as { slug: string; updatedAt: Date }[]);

    for (const page of pages) {
      entries.push({
        loc: `${SITEMAP_BASE}/compare/${page.slug}`,
        lastmod: page.updatedAt,
        changefreq: "weekly",
        priority: 0.55,
      });
    }
  }

  return new Response(buildUrlset(entries), { headers: XML_HEADERS });
}
