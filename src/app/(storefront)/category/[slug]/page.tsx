import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import CategoryGrid from "@/components/category/CategoryGrid";
import { prisma, hasDatabase } from "@/lib/prisma";
import { formatPrice } from "@/lib/money";
import { demoProductsForCategory, type DemoProductRow } from "@/lib/demo-catalog";

/** Database-backed pages must render on demand, never prerender at build. */
export const dynamic = "force-dynamic";

interface CategoryPageProps {
  params: Promise<{
    slug: string;
  }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Filter / sort / pagination permutations.
 *
 * `?sort=price-asc` is a different URL to Google but the same page to a
 * shopper, so every permutation must be `noindex, follow` with a canonical
 * pointing at the clean path. Otherwise a 40-product category multiplies into
 * thousands of near-duplicate URLs and eats the crawl budget the long-tail
 * landing pages need. `robots.ts` also disallows the common ones; this is the
 * belt to that braces, because a query string is not always in the pattern.
 */
const PERMUTATION_KEYS = [
  "sort",
  "page",
  "filter",
  "color",
  "colour",
  "size",
  "min",
  "max",
  "price",
  "material",
  "q",
  "view",
];

function hasPermutation(
  searchParams: Record<string, string | string[] | undefined> | undefined,
): boolean {
  if (!searchParams) return false;
  return PERMUTATION_KEYS.some((key) => {
    const value = searchParams[key];
    if (Array.isArray(value)) return value.some((entry) => entry.length > 0);
    return typeof value === "string" && value.length > 0;
  });
}

const TITLE_MAP: Record<string, string> = {
  "new-arrivals": "New Arrivals",
  "women-new-arrivals": "Women's New Arrivals",
  "men-new-arrivals": "Men's New Arrivals",
  "tabby-collection": "The Tabby Collection",
  denim: "On Trend: Denim",
  "season-edit": "Season Edit",
  gifts: "Gifts & Accessories",
  women: "Women's Collection",
  "women-bags": "Women's Bags & Totes",
  "women-leather-goods": "Women's Small Leather Goods",
  "women-accessories": "Women's Accessories & Jewellery",
  "women-ready-to-wear": "Women's Ready-To-Wear",
  "women-shoes": "Women's Footwear",
  men: "Men's Collection",
  "men-bags": "Men's Bags & Backpacks",
  "men-wallets": "Men's Wallets & Card Cases",
  "men-ready-to-wear": "Men's Ready-To-Wear",
  "men-shoes": "Men's Shoes",
  "men-accessories": "Men's Accessories",
  "men-edits": "Men's Seasonal Edits",
  sale: "Special Sale & Offers",
};

function formatTitle(slug: string): string {
  if (TITLE_MAP[slug]) return TITLE_MAP[slug];
  return slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Translates a category URL slug into real product filters.
 * Unknown slugs match nothing rather than dumping the whole catalog.
 */
function buildWhere(slug: string): Record<string, unknown> {
  const where: Record<string, unknown> = { status: { in: ["ACTIVE", "LIVE"] } };

  if (slug === "women" || slug.startsWith("women-")) {
    where.gender = { in: ["Women", "Unisex"] };
  } else if (slug === "men" || slug.startsWith("men-")) {
    where.gender = { in: ["Men", "Unisex"] };
  }

  if (slug.includes("bags")) {
    where.category = "Bags";
  } else if (slug.includes("shoes")) {
    where.category = "Shoes";
  } else if (slug.includes("wallets")) {
    where.category = "Wallets";
  } else if (slug.includes("accessories")) {
    where.category = "Accessories";
  } else if (slug.includes("leather-goods")) {
    where.category = { in: ["Wallets", "Small Leather Goods"] };
  } else if (slug.includes("ready-to-wear")) {
    where.category = "Ready-To-Wear";
  }

  if (slug.includes("new") || slug.includes("new-arrival")) {
    where.isNew = true;
  } else if (slug.includes("sale") || slug.includes("sale-")) {
    where.compareAtPrice = { not: null };
  }

  if (slug.includes("tabby")) {
    where.collection = { in: ["Tabby", "Soft Tabby"] };
  } else if (slug.includes("season-edit")) {
    where.isFeatured = true;
  } else if (slug.includes("gifts")) {
    where.category = { in: ["Bags", "Wallets", "Accessories"] };
  }

  // Denim and other unmapped slugs intentionally return nothing.
  if (slug === "denim") {
    return { status: { in: ["ACTIVE", "LIVE"] }, name: { contains: "denim", mode: "insensitive" } };
  }

  return where;
}

export async function generateMetadata({
  params,
  searchParams,
}: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const resolvedSearch = searchParams ? await searchParams : undefined;
  const title = formatTitle(slug);
  const permuted = hasPermutation(resolvedSearch);

  return {
    title,
    description: `Shop ${title} at COACH — hand-picked luxury bags, shoes, and accessories with complimentary shipping and 30-day returns.`,
    alternates: { canonical: `/category/${slug}` },
    // A filtered view is a view, not a page: keep it out of the index but let
    // the crawler follow the product links inside it.
    ...(permuted ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title: `${title} | COACH`,
      description: `Shop ${title} at COACH.`,
    },
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { slug } = await params;
  const categoryTitle = formatTitle(slug);

  const rows: DemoProductRow[] = hasDatabase()
    ? await prisma.product.findMany({
        where: buildWhere(slug) as never,
        orderBy: [{ isNew: "desc" }, { createdAt: "desc" }],
      })
    : demoProductsForCategory(slug);

  const gridProducts = rows.map((product) => ({
    id: product.id,
    name: product.name,
    price: product.price.toNumber(),
    priceLabel: formatPrice(product.price.toNumber(), product.currency),
    image: product.images[0] ?? "",
    images: product.images,
    description: product.description,
    inventory: product.inventory,
    colors: (product.colourways ?? []).filter((color) => (color.inventory ?? product.inventory) > 0)
      .map((color) => ({ name: color.name, image: color.images?.[0] })),
    compareAtPriceLabel: product.compareAtPrice
      ? formatPrice(product.compareAtPrice.toNumber(), product.currency)
      : null,
    isNew: product.isNew,
    category: product.category,
    subcategory: product.subcategory,
  }));

  return (
    <div className="catalog-list">
      <header className="mx-auto max-w-lg px-6 pb-7 pt-8 text-center lg:py-12">
        <h1 className="mx-auto max-w-[23ch] text-[clamp(1.65rem,5.8vw,2.5rem)] font-bold leading-[1.07]">{categoryTitle}</h1>
      </header>

      <div className="pb-20 lg:pb-24">
        {gridProducts.length === 0 ? (
          <div className="py-16 text-center px-6">
            <p className="headline-serif text-2xl text-ink mb-4">
              Nothing here just yet.
            </p>
            <p className="text-sm text-muted mb-8">
              This edit is being restocked — explore our newest arrivals in
              the meantime.
            </p>
            <Link href="/category/new-arrivals" className="btn-outline">
              Shop New Arrivals
            </Link>
          </div>
        ) : (
          <CategoryGrid products={gridProducts} />
        )}
      </div>
    </div>
  );
}
