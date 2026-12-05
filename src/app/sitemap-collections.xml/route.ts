import type { MetadataRoute } from "next";
import { prisma, hasDatabase } from "@/lib/prisma";
import {
  SITEMAP_BASE,
  SITEMAP_LIVE_STATUS,
  XML_HEADERS,
  buildUrlset,
  type SitemapEntry,
} from "@/lib/sitemap";

/**
 * /sitemap-collections.xml — the storefront's own category routes plus every
 * programmatic COLLECTION / PRICE_BAND page the PSEO bot published.
 */
export const revalidate = 1800;

const STATIC_PATHS: { path: string; changefreq: SitemapEntry["changefreq"]; priority: number }[] = [
  { path: "/", changefreq: "daily", priority: 1.0 },
  { path: "/category/new-arrivals", changefreq: "daily", priority: 0.9 },
  { path: "/category/sale", changefreq: "daily", priority: 0.9 },
  { path: "/category/women", changefreq: "weekly", priority: 0.85 },
  { path: "/category/men", changefreq: "weekly", priority: 0.85 },
  { path: "/category/women-bags", changefreq: "weekly", priority: 0.8 },
  { path: "/category/women-shoes", changefreq: "weekly", priority: 0.75 },
  { path: "/category/women-leather-goods", changefreq: "weekly", priority: 0.75 },
  { path: "/category/men-bags", changefreq: "weekly", priority: 0.75 },
  { path: "/category/men-wallets", changefreq: "weekly", priority: 0.7 },
  { path: "/category/tabby-collection", changefreq: "weekly", priority: 0.75 },
  { path: "/category/season-edit", changefreq: "weekly", priority: 0.7 },
  { path: "/category/gifts", changefreq: "weekly", priority: 0.7 },
  { path: "/about-us", changefreq: "monthly", priority: 0.4 },
  { path: "/customer-care", changefreq: "monthly", priority: 0.4 },
  { path: "/shipping", changefreq: "monthly", priority: 0.4 },
  { path: "/returns", changefreq: "monthly", priority: 0.4 },
  { path: "/faq", changefreq: "monthly", priority: 0.4 },
];

export async function GET() {
  const now = new Date();
  const entries: SitemapEntry[] = STATIC_PATHS.map((entry) => ({
    loc: `${SITEMAP_BASE}${entry.path === "/" ? "" : entry.path}`,
    lastmod: now,
    changefreq: entry.changefreq,
    priority: entry.priority,
  }));

  if (hasDatabase()) {
    const pages = await prisma.landingPage
      .findMany({
        where: { status: "LIVE", type: { in: ["COLLECTION", "PRICE_BAND"] } },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 45000,
      })
      .catch(() => [] as { slug: string; updatedAt: Date }[]);

    for (const page of pages) {
      entries.push({
        loc: `${SITEMAP_BASE}/c/${page.slug}`,
        lastmod: page.updatedAt,
        changefreq: "weekly",
        priority: 0.6,
      });
    }
  }

  return new Response(buildUrlset(entries), { headers: XML_HEADERS });
}
