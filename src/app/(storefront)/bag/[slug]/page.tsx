import React from "react";
import Link from "next/link";
import { canonicalSiteUrl } from "@/lib/site-url";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProductDetailClient from "@/components/product/ProductDetailClient";
import ProductReviews from "@/components/product/pdp/ProductReviews";
import PriceWatchForm from "@/components/product/pdp/PriceWatchForm";
import ReviewForm from "@/components/product/pdp/ReviewForm";
import { getCatalogueProduct, getRelatedProducts, toVariantSource } from "@/lib/catalog";
import { prisma, hasDatabase } from "@/lib/prisma";
import { formatPrice } from "@/lib/money";
import { resolveColourways } from "@/lib/product-variants";
import {
  getProductReviews,
  summariseReviews,
  type ProductReview,
  type ReviewSummary,
} from "@/lib/reviews";
import type { DemoProductRow } from "@/lib/demo-catalog";

/**
 * Keyword-bearing product URL: /bag/coach-tabby-shoulder-bag-26-cy824
 *
 * `/product/[id]` (the cuid URL) still works; this route is the one that can
 * rank, because the slug carries the search term. Both render the same client
 * component, so behaviour cannot drift.
 */
export const dynamic = "force-dynamic";

const BASE = canonicalSiteUrl();

interface BagPageProps {
  params: Promise<{ slug: string }>;
}

/** Verified reviews from the Review table; falls back to the fixture list. */
async function loadReviews(
  productId: string,
): Promise<{ reviews: ProductReview[]; summary: ReviewSummary }> {
  if (hasDatabase()) {
    try {
      const rows = await prisma.review.findMany({
        where: { productId, status: "APPROVED" },
        orderBy: { createdAt: "desc" },
        take: 50,
      });
      if (rows.length > 0) {
        const reviews: ProductReview[] = rows.map((row) => ({
          id: row.id,
          author: row.author,
          date: row.createdAt.toISOString().slice(0, 10),
          rating: row.rating,
          title: `${row.rating}-star review`,
          body: row.body,
          verifiedPurchase: true,
          source: "customer",
          useCase: "Everyday",
          helpful: 0,
          notHelpful: 0,
        }));
        return { reviews, summary: summariseReviews(reviews) };
      }
    } catch {
      // Review table not migrated yet — fall through to the fixture list.
    }
  }
  const reviews = getProductReviews();
  return { reviews, summary: summariseReviews(reviews) };
}

export async function generateMetadata({ params }: BagPageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = await getCatalogueProduct(slug);
  if (!entry) return { title: "Bag not found" };

  const product = entry.row;
  const description =
    product.description ??
    `Shop the ${product.name} at World Coach — authentic Coach, tracked worldwide shipping, 30-day returns.`;

  return {
    title: `${product.name} — ${formatPrice(product.price.toNumber(), product.currency)}`,
    description,
    alternates: { canonical: `/bag/${product.slug}` },
    openGraph: {
      title: `${product.name} | World Coach`,
      description,
      images: product.images.length > 0 ? [{ url: product.images[0] }] : undefined,
      type: "website",
    },
  };
}

export default async function BagPage({ params }: BagPageProps) {
  const { slug } = await params;
  const entry = await getCatalogueProduct(slug);
  if (!entry) notFound();

  const { row: product } = entry;
  const colourways = resolveColourways(toVariantSource(product));
  const { reviews, summary } = await loadReviews(product.id);

  const related: DemoProductRow[] = await getRelatedProducts(product.category, product.id);
  const relatedProducts = related.map((item) => ({
    id: item.id,
    slug: item.slug,
    name: item.name,
    price: item.price.toNumber(),
    priceLabel: formatPrice(item.price.toNumber(), item.currency),
    image: item.images[0] ?? "",
  }));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description ?? undefined,
    sku: product.sku ?? product.id,
    mpn: product.sku ?? product.id,
    category: product.category,
    brand: { "@type": "Brand", name: "Coach" },
    image: product.images.length > 0 ? product.images : undefined,
    url: `${BASE}/bag/${product.slug}`,
    offers: {
      "@type": "Offer",
      url: `${BASE}/bag/${product.slug}`,
      price: product.price.toNumber(),
      priceCurrency: product.currency,
      itemCondition: "https://schema.org/NewCondition",
      availability:
        product.inventory > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: { "@type": "Organization", name: "World Coach", url: BASE },
    },
    // Only verifiable reviews: sample content must never claim a rating.
    ...(summary.count > 0 && !summary.isDemonstration
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: summary.average,
            reviewCount: summary.count,
          },
        }
      : {}),
  };

  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      {
        "@type": "ListItem",
        position: 2,
        name: product.category,
        item: `${BASE}/category/${product.category.toLowerCase()}`,
      },
      { "@type": "ListItem", position: 3, name: product.name, item: `${BASE}/bag/${product.slug}` },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }}
      />

      <div className="catalog-detail">
        <div className="hidden lg:block max-w-[1440px] mx-auto px-12 pt-5">
          <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] uppercase tracking-[0.14em] text-muted">
              <li>
                <Link href="/" className="hover:text-ink transition-colors">
                  Home
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link
                  href={`/category/${product.category.toLowerCase()}`}
                  className="hover:text-ink transition-colors"
                >
                  {product.category}
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="min-w-0 max-w-[210px] truncate text-ink sm:max-w-none">
                {product.name}
              </li>
            </ol>
          </nav>
        </div>

        <ProductDetailClient
          key={product.id}
          product={{
            id: product.id,
            slug: product.slug,
            name: product.name,
            description: product.description,
            price: product.price.toNumber(),
            compareAtPrice: product.compareAtPrice ? product.compareAtPrice.toNumber() : null,
            currency: product.currency,
            category: product.category,
            subcategory: product.subcategory,
            gender: product.gender,
            collection: product.collection,
            image: product.images[0] ?? "",
            images: product.images,
            sku: product.sku,
            inventory: product.inventory,
            isNew: product.isNew,
            colourways,
            hasRecordedColors: Boolean(product.colourways?.length),
          }}
          reviewSummary={summary}
        />

        {/* Price-drop capture: the only writer of PriceWatch rows. */}
        <div className="mx-auto max-w-[1440px] px-5 pb-10 sm:px-8 lg:px-12">
          <PriceWatchForm
            productId={product.id}
            price={product.price.toNumber()}
            currency={product.currency}
          />
        </div>
      </div>

      <ProductReviews reviews={reviews} summary={summary} />

      {/* Review capture: the only writer of Review rows. */}
      <div className="mx-auto w-full max-w-[1100px] px-4 pb-16 sm:px-7 lg:px-10">
        <ReviewForm productId={product.id} />
      </div>

      {/* Internal-link block: every product page distributes crawl equity. */}
      <section className="mx-auto max-w-[1440px] px-6 py-16 lg:px-12">
        <h2 className="text-[11px] uppercase tracking-[0.18em] text-muted">Keep looking</h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {relatedProducts.slice(0, 6).map((item) => (
            // `item.slug`, not `item.id`: linking the cuid sent crawlers to a
            // URL that 308s straight back here, wasting the crawl and the
            // internal link's equity.
            <Link key={item.id} href={`/bag/${item.slug}`} className="group">
              <div className="aspect-square overflow-hidden bg-neutral-100">
                {item.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.image}
                    alt={item.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition group-hover:scale-105"
                  />
                ) : null}
              </div>
              <p className="mt-2 text-sm">{item.name}</p>
              <p className="text-sm text-neutral-500">{item.priceLabel}</p>
            </Link>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[11px] uppercase tracking-[0.14em] text-muted">
          <Link href={`/category/${product.category.toLowerCase()}`} className="hover:text-ink">
            All {product.category}
          </Link>
          <Link href="/category/new-arrivals" className="hover:text-ink">
            New arrivals
          </Link>
          <Link href="/category/sale" className="hover:text-ink">
            Sale
          </Link>
          <Link href="/category/women-bags" className="hover:text-ink">
            Women&apos;s bags
          </Link>
        </div>
      </section>
    </>
  );
}

