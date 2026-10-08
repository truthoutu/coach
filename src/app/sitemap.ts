import type { MetadataRoute } from "next";
import { prisma, hasDatabase } from "@/lib/prisma";
import { SITE_URL } from "@/lib/seo";

/** Static info + category routes that always exist. */
const STATIC_PATHS: { path: string; changeFrequency: MetadataRoute.Sitemap[0]["changeFrequency"]; priority: number }[] = [
  { path: "/", changeFrequency: "daily", priority: 1.0 },
  { path: "/category/new-arrivals", changeFrequency: "daily", priority: 0.9 },
  { path: "/category/women", changeFrequency: "weekly", priority: 0.85 },
  { path: "/category/men", changeFrequency: "weekly", priority: 0.85 },
  { path: "/category/women-bags", changeFrequency: "weekly", priority: 0.8 },
  { path: "/category/shoes", changeFrequency: "weekly", priority: 0.8 },
  { path: "/category/wallets", changeFrequency: "weekly", priority: 0.75 },
  { path: "/category/sale", changeFrequency: "daily", priority: 0.9 },
  { path: "/category/gifts", changeFrequency: "weekly", priority: 0.7 },
  { path: "/category/women-new-arrivals", changeFrequency: "daily", priority: 0.8 },
  { path: "/category/men-new-arrivals", changeFrequency: "daily", priority: 0.8 },
  { path: "/category/tabby-collection", changeFrequency: "weekly", priority: 0.75 },
  { path: "/category/season-edit", changeFrequency: "weekly", priority: 0.7 },
  { path: "/category/women-shoes", changeFrequency: "weekly", priority: 0.75 },
  { path: "/category/men-shoes", changeFrequency: "weekly", priority: 0.7 },
  { path: "/category/women-ready-to-wear", changeFrequency: "weekly", priority: 0.7 },
  { path: "/about-us", changeFrequency: "monthly", priority: 0.4 },
  { path: "/customer-care", changeFrequency: "monthly", priority: 0.4 },
  { path: "/shipping", changeFrequency: "monthly", priority: 0.4 },
  { path: "/returns", changeFrequency: "monthly", priority: 0.4 },
  { path: "/faq", changeFrequency: "monthly", priority: 0.4 },
  { path: "/privacy-policy", changeFrequency: "yearly", priority: 0.2 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.2 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = STATIC_PATHS.map((s) => ({
    url: `${SITE_URL}${s.path === "/" ? "" : s.path}`,
    lastModified: now,
    changeFrequency: s.changeFrequency,
    priority: s.priority,
  }));

  let productEntries: MetadataRoute.Sitemap = [];

  if (hasDatabase()) {
    try {
      const products = await prisma.product.findMany({
        where: { status: "ACTIVE" },
        select: { id: true, updatedAt: true, slug: true },
        orderBy: { updatedAt: "desc" },
        take: 5000,
      });

      productEntries = products.map((p) => ({
        url: `${SITE_URL}/product/${p.id}`,
        lastModified: p.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.7,
      }));
    } catch {
      // Database unavailable during build — static entries only
    }
  }

  return [...staticEntries, ...productEntries];
}
