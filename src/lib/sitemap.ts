/**
 * Shared sitemap plumbing.
 *
 * The catalogue outgrew a single file: products, collection pages, editorial
 * guides and comparison pages all churn on different clocks. One flat sitemap
 * means every product price change re-writes the whole document and Google
 * re-reads all of it. A sitemap **index** with four children lets a crawler
 * fetch only the part that changed — which is the entire point of Bot 2.
 */

export const SITEMAP_BASE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.coachbagoutlets.com";

/** "ACTIVE" is canonical; "LIVE" is the alias the workers write. */
export const SITEMAP_LIVE_STATUS = ["ACTIVE", "LIVE"] as const;

export interface SitemapEntry {
  loc: string;
  lastmod?: Date | string | null;
  changefreq?: "daily" | "weekly" | "monthly";
  priority?: number;
}

export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isoDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

/** A `<urlset>` document. Unknown entries are skipped, never emitted blank. */
export function buildUrlset(entries: SitemapEntry[]): string {
  const urls = entries
    .filter((entry) => Boolean(entry.loc))
    .map((entry) => {
      const lastmod = isoDate(entry.lastmod);
      return [
        "  <url>",
        `    <loc>${xmlEscape(entry.loc)}</loc>`,
        lastmod ? `    <lastmod>${lastmod}</lastmod>` : null,
        entry.changefreq ? `    <changefreq>${entry.changefreq}</changefreq>` : null,
        entry.priority !== undefined ? `    <priority>${entry.priority.toFixed(1)}</priority>` : null,
        "  </url>",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

/** A `<sitemapindex>` pointing at the children. */
export function buildSitemapIndex(children: string[], lastmod: Date = new Date()): string {
  const entries = children
    .map(
      (child) => `  <sitemap>
    <loc>${xmlEscape(`${SITEMAP_BASE}/${child}`)}</loc>
    <lastmod>${lastmod.toISOString()}</lastmod>
  </sitemap>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</sitemapindex>
`;
}

export const XML_HEADERS = {
  "content-type": "application/xml; charset=utf-8",
  "cache-control": "public, max-age=1800, s-maxage=1800",
} as const;
