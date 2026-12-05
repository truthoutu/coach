import { prisma, hasDatabase } from "@/lib/prisma";
import { SITEMAP_BASE, XML_HEADERS, buildUrlset, type SitemapEntry } from "@/lib/sitemap";

/**
 * /sitemap-guides.xml — editorial GUIDE pages (size guides, "how to spot a
 * fake", model-vs-model explainers). Separate from collections because they
 * change on a monthly clock and should not be re-crawled with the catalogue.
 */
export const revalidate = 3600;

export async function GET() {
  const entries: SitemapEntry[] = [];

  if (hasDatabase()) {
    const guides = await prisma.landingPage
      .findMany({
        where: { status: "LIVE", type: "GUIDE" },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 5000,
      })
      .catch(() => [] as { slug: string; updatedAt: Date }[]);

    for (const guide of guides) {
      entries.push({
        loc: `${SITEMAP_BASE}/c/${guide.slug}`,
        lastmod: guide.updatedAt,
        changefreq: "monthly",
        priority: 0.5,
      });
    }
  }

  return new Response(buildUrlset(entries), { headers: XML_HEADERS });
}
