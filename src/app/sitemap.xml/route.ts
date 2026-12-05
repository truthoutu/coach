import { buildSitemapIndex, XML_HEADERS } from "@/lib/sitemap";

/**
 * /sitemap.xml — the index.
 *
 * Four children, one per change cadence. This route replaces the old flat
 * `sitemap.ts`: a single document had to be regenerated whenever any product
 * price moved, and crawlers re-read every URL to find the one that changed.
 */
export const revalidate = 1800;

const CHILDREN = [
  "sitemap-products.xml",
  "sitemap-collections.xml",
  "sitemap-guides.xml",
  "sitemap-compare.xml",
];

export async function GET() {
  return new Response(buildSitemapIndex(CHILDREN), { headers: XML_HEADERS });
}
