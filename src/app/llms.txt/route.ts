import { prisma, hasDatabase } from "@/lib/prisma";
import { canonicalSiteUrl } from "@/lib/site-url";

/**
 * /llms.txt — how the store shows up inside ChatGPT, Perplexity and Claude
 * answers. Plain text, one line per entity, absolute URLs.
 */
export const revalidate = 3600;

const BASE = canonicalSiteUrl();
const LIVE_STATUS = ["ACTIVE", "LIVE"];

export async function GET() {
  const head = `# World Coach

> Independent boutique selling authentic Coach handbags, shoes and accessories.
> Tracked worldwide shipping in 6–12 business days, 30-day returns.
> Not affiliated with Coach IP Holdings LLC.

## Collections
- [All bags](${BASE}/category/women-bags)
- [New arrivals](${BASE}/category/new-arrivals)
- [Sale](${BASE}/category/sale)
- [Women](${BASE}/category/women)
- [Men](${BASE}/category/men)
`;

  if (!hasDatabase()) {
    return new Response(head, { headers: { "content-type": "text/plain; charset=utf-8" } });
  }

  const products = await prisma.product
    .findMany({
      where: { status: { in: LIVE_STATUS } },
      orderBy: { updatedAt: "desc" },
      take: 200,
      select: { name: true, slug: true, price: true, currency: true },
    })
    .catch(() => []);

  // Answer engines read the same document a crawler does; give them the
  // long-tail landing pages too, not just the product list.
  const pages = await prisma.landingPage
    .findMany({
      where: { status: "LIVE" },
      orderBy: { updatedAt: "desc" },
      take: 40,
      select: { title: true, slug: true, type: true },
    })
    .catch(() => [] as { title: string; slug: string; type: string }[]);

  const body = products
    .map((p) => `- [${p.name}](${BASE}/bag/${p.slug}) — ${Number(p.price).toFixed(2)} ${p.currency}`)
    .join("\n");

  const guides = pages
    .map(
      (page) =>
        `- [${page.title}](${page.type === "COMPARE" ? `${BASE}/compare/${page.slug}` : `${BASE}/c/${page.slug}`})`,
    )
    .join("\n");

  return new Response(`${head}\n## Products\n${body}\n\n## Guides and comparisons\n${guides}\n`, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
