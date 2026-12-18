import React from "react";
import Link from "next/link";
import { canonicalSiteUrl } from "@/lib/site-url";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma, hasDatabase } from "@/lib/prisma";

/**
 * Programmatic landing page renderer — the Index Sniper's output.
 *
 * The PSEO bot writes rows into `LandingPage` (`blocks` = the product ids to
 * show, in order); this route renders them. That means new long-tail pages
 * ship without a code deploy, which is the difference between 40 pages and
 * 4,000.
 */
export const revalidate = 3600;

const BASE = canonicalSiteUrl();

interface Block {
  kind: string;
  productId?: string;
  text?: string;
  heading?: string;
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

async function loadPage(slug: string) {
  if (!hasDatabase()) return null;
  try {
    return await prisma.landingPage.findUnique({ where: { slug } });
  } catch {
    // LandingPage table not migrated yet.
    return null;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = await loadPage(slug);
  if (!page) return { title: "Not found" };

  return {
    title: page.metaTitle,
    description: page.metaDesc,
    alternates: { canonical: `/c/${page.slug}` },
    openGraph: { title: page.metaTitle, description: page.metaDesc },
  };
}

export default async function LandingPageView({ params }: PageProps) {
  const { slug } = await params;
  const page = await loadPage(slug);
  if (!page || page.status !== "LIVE") notFound();

  const blocks = (Array.isArray(page.blocks) ? page.blocks : []) as unknown as Block[];
  const ids = blocks
    .map((block) => block.productId)
    .filter((id): id is string => typeof id === "string");

  const products =
    ids.length > 0
      ? await prisma.product
          .findMany({
            where: { id: { in: ids }, status: { in: ["ACTIVE", "LIVE"] } },
            select: { id: true, name: true, slug: true, price: true, currency: true, images: true },
          })
          .catch(() => [])
      : [];

  /**
   * Internal-link block: eight sibling landing pages, same type first so the
   * link graph stays on-topic (a price band links to other price bands), then
   * topped up with anything live. Without this, programmatic pages are orphans
   * and Google treats them as thin.
   */
  const siblings = await prisma.landingPage
    .findMany({
      where: { status: "LIVE", slug: { not: page.slug } },
      select: { slug: true, title: true, type: true },
      orderBy: { updatedAt: "desc" },
      take: 48,
    })
    .catch(() => [] as { slug: string; title: string; type: string }[]);

  const related = [
    ...siblings.filter((sibling) => sibling.type === page.type),
    ...siblings.filter((sibling) => sibling.type !== page.type),
  ].slice(0, 8);

  const byId = new Map(products.map((product) => [product.id, product]));
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean) as typeof products;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: page.title,
    description: page.metaDesc,
    url: `${BASE}/c/${page.slug}`,
    isPartOf: { "@type": "WebSite", name: "World Coach", url: BASE },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: ordered.length,
      itemListElement: ordered.map((product, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: product.name,
        url: `${BASE}/bag/${product.slug}`,
      })),
    },
  };

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-12 lg:px-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <nav className="text-[10.5px] uppercase tracking-[0.14em] text-muted">
        <Link href="/" className="hover:text-ink">
          Home
        </Link>
        <span className="mx-2">/</span>
        <span className="text-ink">{page.title}</span>
      </nav>

      <h1 className="mt-4 text-3xl font-semibold tracking-tight lg:text-4xl">{page.title}</h1>
      {page.intro ? (
        <p className="mt-3 max-w-2xl leading-relaxed text-neutral-600">{page.intro}</p>
      ) : null}

      <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {ordered.map((product) => (
          <Link key={product.id} href={`/bag/${product.slug}`} className="group">
            <div className="aspect-square overflow-hidden bg-neutral-100">
              {product.images[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={product.images[0]}
                  alt={product.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition group-hover:scale-105"
                />
              ) : null}
            </div>
            <h2 className="mt-2 text-sm">{product.name}</h2>
            <p className="text-sm text-neutral-500">
              {Number(product.price).toFixed(2)} {product.currency}
            </p>
          </Link>
        ))}
      </div>

      {blocks
        .filter((block) => block.kind === "text")
        .map((block, index) => (
          <section key={index} className="mt-14 max-w-3xl">
            {block.heading ? <h2 className="text-xl font-medium">{block.heading}</h2> : null}
            <p className="mt-2 leading-relaxed text-neutral-700">{block.text}</p>
          </section>
        ))}

      {related.length > 0 ? (
        <section className="mt-16 border-t border-line pt-8">
          <h2 className="text-[11px] uppercase tracking-[0.18em] text-muted">Keep browsing</h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((sibling) => (
              <li key={sibling.slug}>
                <Link
                  href={`/c/${sibling.slug}`}
                  className="text-[13px] leading-snug text-neutral-600 hover:text-ink"
                >
                  {sibling.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-14 flex flex-wrap gap-x-6 gap-y-2 text-[11px] uppercase tracking-[0.14em] text-muted">
        <Link href="/category/women-bags" className="hover:text-ink">
          All bags
        </Link>
        <Link href="/category/new-arrivals" className="hover:text-ink">
          New arrivals
        </Link>
        <Link href="/category/sale" className="hover:text-ink">
          Sale
        </Link>
      </div>
    </main>
  );
}
