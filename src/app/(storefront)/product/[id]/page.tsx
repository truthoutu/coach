import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProductDetailClient from "@/components/product/ProductDetailClient";
import YouMayAlsoLike from "@/components/product/pdp/YouMayAlsoLike";
import RecentlyViewed from "@/components/product/pdp/RecentlyViewed";
import ProductReviews from "@/components/product/pdp/ProductReviews";
import { getCatalogueProduct, getProductByKey, getRelatedProducts } from "@/lib/catalog";
import { formatPrice } from "@/lib/money";
import { getProductReviews, summariseReviews } from "@/lib/reviews";
import type { DemoProductRow } from "@/lib/demo-catalog";

/** Database-backed page: render on demand so builds never need a database. */
export const dynamic = "force-dynamic";

interface ProductPageProps {
  params: Promise<{
    id: string;
  }>;
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { id } = await params;
  const product = await getProductByKey(id);

  if (!product) {
    return { title: "Product Not Found" };
  }

  const description =
    product.description ??
    `Shop ${product.name} at COACH — hand-picked luxury with complimentary shipping and 30-day returns.`;

  return {
    title: product.name,
    description,
    alternates: { canonical: `/product/${product.id}` },
    openGraph: {
      title: `${product.name} | COACH`,
      description,
      images: product.images.length > 0 ? [{ url: product.images[0] }] : undefined,
      type: "website",
    },
  };
}

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const { id } = await params;

  const entry = await getCatalogueProduct(id);

  if (!entry) {
    return notFound();
  }

  const { row: product, colourways } = entry;

  const related: DemoProductRow[] = await getRelatedProducts(
    product.category,
    product.id,
  );

  const relatedProducts = related.map((item) => ({
    id: item.id,
    name: item.name,
    price: item.price.toNumber(),
    priceLabel: formatPrice(item.price.toNumber(), item.currency),
    compareAtPriceLabel: item.compareAtPrice
      ? formatPrice(item.compareAtPrice.toNumber(), item.currency)
      : null,
    image: item.images[0] ?? "",
    images: item.images,
    isNew: item.isNew,
    category: item.category,
  }));

  const reviews = getProductReviews();
  const reviewSummary = summariseReviews(reviews);

  // Structured data for search engines
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description ?? undefined,
    sku: product.sku ?? undefined,
    category: product.category,
    image: product.images.length > 0 ? product.images : undefined,
    offers: {
      "@type": "Offer",
      price: product.price.toNumber(),
      priceCurrency: product.currency,
      availability:
        product.inventory > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
    },
    // Only structured data we can actually stand behind: no aggregateRating
    // until real reviews exist, because search engines treat it as a claim.
    ...(reviewSummary.count > 0 && !reviewSummary.isDemonstration
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: reviewSummary.average,
            reviewCount: reviewSummary.count,
          },
        }
      : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <div className="catalog-detail">
        <div className="hidden lg:block max-w-[1440px] mx-auto px-12 pt-5">
          <nav aria-label="Breadcrumb" data-pdp-breadcrumbs="">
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
              <li
                aria-current="page"
                className="min-w-0 max-w-[210px] truncate text-ink sm:max-w-none"
              >
                {product.name}
              </li>
            </ol>
          </nav>
        </div>

        <ProductDetailClient key={product.id}
          product={{
            id: product.id,
            slug: product.slug,
            name: product.name,
            description: product.description,
            price: product.price.toNumber(),
            compareAtPrice: product.compareAtPrice
              ? product.compareAtPrice.toNumber()
              : null,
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
          reviewSummary={reviewSummary}
        />
      </div>

      <YouMayAlsoLike products={relatedProducts} />

      <RecentlyViewed key={product.id} productId={product.id} />
      <ProductReviews reviews={reviews} summary={reviewSummary} />
    </>
  );
}
