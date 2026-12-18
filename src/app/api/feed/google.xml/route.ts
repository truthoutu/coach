import { prisma, hasDatabase } from "@/lib/prisma";
import { canonicalSiteUrl } from "@/lib/site-url";

/**
 * Google Merchant Center RSS 2.0 feed.
 *
 * Point GMC at https://<your-domain>/api/feed/google.xml and let it pull. This
 * is the single highest-leverage surface in the store: free Shopping listings
 * for people who type "coach bag" in any target country.
 *
 * Rules GMC actually enforces:
 *  - id must be stable            → SKU when we have it, else the row id
 *  - price must match the page    → single source (Product.price + currency)
 *  - image_link must be reachable → Cloudinary URLs, never hotlinked scene7
 *  - identifier_exists=no only when we genuinely have no GTIN/MPN
 */
export const revalidate = 1800;

export const dynamic = "force-dynamic";

const BASE = canonicalSiteUrl();
const LIVE_STATUS = ["ACTIVE", "LIVE"];

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const header = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
  <title>World Coach</title>
  <link>${esc(BASE)}</link>
  <description>Authentic Coach bags, shipped worldwide.</description>
`;

  if (!hasDatabase()) {
    return new Response(header + "</channel>\n</rss>\n", {
      headers: { "content-type": "application/xml; charset=utf-8" },
    });
  }

  let products: Awaited<ReturnType<typeof prisma.product.findMany>> = [];
  try {
    products = await prisma.product.findMany({
      where: { status: { in: LIVE_STATUS } },
      orderBy: { updatedAt: "desc" },
      take: 5000,
    });
  } catch {
    // Database unreachable (e.g. cold Neon at build time): return an empty
    // feed rather than crashing the prerender. Bots repopulate it at runtime.
    return new Response(`${header}</channel>\n</rss>\n`, {
      headers: { "content-type": "application/xml; charset=utf-8" },
    });
  }

  const items = products
    .map((product) => {
      const image = product.images?.[0];
      if (!image) return "";
      const price = Number(product.price).toFixed(2);
      const link = `${BASE}/bag/${product.slug}`;
      const identifier = product.gtin
        ? `    <g:gtin>${esc(product.gtin)}</g:gtin>\n    <g:identifier_exists>yes</g:identifier_exists>`
        : product.sku
          ? `    <g:mpn>${esc(product.sku)}</g:mpn>\n    <g:identifier_exists>yes</g:identifier_exists>`
          : `    <g:identifier_exists>no</g:identifier_exists>`;

      // GMC wants one tag per image, not a comma list.
      const extraImages = product.images
        .slice(1, 6)
        .map((url) => `    <g:additional_image_link>${esc(url)}</g:additional_image_link>`)
        .join("\n");

      return `  <item>
    <g:id>${esc(product.sku ?? product.id)}</g:id>
    <g:title>${esc(product.name.slice(0, 150))}</g:title>
    <g:description>${esc((product.description ?? product.name).slice(0, 4900))}</g:description>
    <g:link>${esc(link)}</g:link>
    <g:image_link>${esc(image)}</g:image_link>
${extraImages}
    <g:availability>${product.inventory > 0 ? "in_stock" : "out_of_stock"}</g:availability>
    <g:price>${price} ${esc(product.currency)}</g:price>${
      product.compareAtPrice && Number(product.compareAtPrice) > Number(product.price)
        ? `\n    <g:sale_price>${price} ${esc(product.currency)}</g:sale_price>`
        : ""
    }
    <g:condition>new</g:condition>
    <g:brand>${esc(product.brand ?? "Coach")}</g:brand>
    <g:product_type>${esc(product.category)}${product.subcategory ? ` &gt; ${esc(product.subcategory)}` : ""}</g:product_type>
    <g:google_product_category>Apparel &amp; Accessories &gt; Handbags</g:google_product_category>
${identifier}
  </item>`;
    })
    .filter(Boolean)
    .join("\n");

  return new Response(`${header}${items}\n</channel>\n</rss>\n`, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=1800, s-maxage=1800",
    },
  });
}
