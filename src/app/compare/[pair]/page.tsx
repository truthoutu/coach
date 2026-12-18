import React from "react";
import Link from "next/link";
import { canonicalSiteUrl } from "@/lib/site-url";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma, hasDatabase } from "@/lib/prisma";

/**
 * /compare/[a]-vs-[b] — the Index Sniper's comparison surface.
 *
 * "coach tabby 26 vs brooklyn 28" is a query with commercial intent and almost
 * no good answer from the brand itself, which is exactly the kind of page a
 * small store can hold. The diff table is generated from the two product rows,
 * so it can never contradict the prices on the product pages.
 *
 * Resolution order:
 *   1. a COMPARE row in `LandingPage` (the bot decides which pairs exist, and
 *      that row is what the sitemap lists and the indexer pings)
 *   2. a direct `<slug>-vs-<slug>` pair of live products, so an internal link
 *      to a pair the bot has not generated yet still resolves instead of 404s
 */
export const revalidate = 3600;

const BASE = canonicalSiteUrl();
const LIVE_STATUS = ["ACTIVE", "LIVE"] as const;

interface ComparePageProps {
  params: Promise<{ pair: string }>;
}

type CompareProduct = {
  id: string;
  slug: string;
  name: string;
  price: unknown;
  currency: string;
  category: string;
  collection: string | null;
  sku: string | null;
  inventory: number;
  compareAtPrice: unknown;
  images: string[];
  description: string | null;
};

/** Every place `-vs-` could split the pair, so slugs with hyphens still work. */
function splitCandidates(pair: string): [string, string][] {
  const out: [string, string][] = [];
  const needle = "-vs-";
  let index = pair.indexOf(needle);
  while (index !== -1) {
    const left = pair.slice(0, index);
    const right = pair.slice(index + needle.length);
    if (left.length > 0 && right.length > 0) out.push([left, right]);
    index = pair.indexOf(needle, index + 1);
  }
  return out;
}

async function loadPair(pair: string): Promise<[CompareProduct, CompareProduct] | null> {
  if (!hasDatabase()) return null;

  try {
    const page = await prisma.landingPage.findUnique({ where: { slug: pair } });
    if (page && page.type === "COMPARE" && page.status === "LIVE") {
      const blocks = (Array.isArray(page.blocks) ? page.blocks : []) as unknown as {
        productId?: string;
      }[];
      const ids = blocks
        .map((block) => block.productId)
        .filter((id): id is string => typeof id === "string")
        .slice(0, 2);

      if (ids.length === 2) {
        const rows = (await prisma.product.findMany({
          where: { id: { in: ids }, status: { in: [...LIVE_STATUS] } },
        })) as unknown as CompareProduct[];
        const byId = new Map(rows.map((row) => [row.id, row]));
        const left = byId.get(ids[0]);
        const right = byId.get(ids[1]);
        if (left && right) return [left, right];
      }
    }

    for (const [leftSlug, rightSlug] of splitCandidates(pair)) {
      const rows = (await prisma.product.findMany({
        where: { slug: { in: [leftSlug, rightSlug] }, status: { in: [...LIVE_STATUS] } },
      })) as unknown as CompareProduct[];
      const bySlug = new Map(rows.map((row) => [row.slug, row]));
      const left = bySlug.get(leftSlug);
      const right = bySlug.get(rightSlug);
      if (left && right) return [left, right];
    }
  } catch {
    // Table not migrated / database unreachable — treated as "no such pair".
  }

  return null;
}

function money(value: unknown, currency: string): string {
  return `${Number(value).toFixed(2)} ${currency}`;
}

/** Millimetre-ish size token: Coach names carry the size (Tabby 26, Brooklyn 28). */
function sizeToken(name: string): number | null {
  const match = name.match(/\b(\d{2})\b/);
  if (!match) return null;
  const size = Number(match[1]);
  return size >= 15 && size <= 45 ? size : null;
}

/** The auto-written paragraph: only facts that exist in both rows. */
function diffSummary(a: CompareProduct, b: CompareProduct): string {
  const priceA = Number(a.price);
  const priceB = Number(b.price);
  const cheaper = priceA === priceB ? null : priceA < priceB ? a : b;
  const dearer = cheaper === a ? b : a;
  const delta = Math.abs(priceA - priceB);

  const parts: string[] = [
    `${a.name} is priced at ${money(a.price, a.currency)}; ${b.name} at ${money(b.price, b.currency)}.`,
  ];

  if (cheaper && dearer) {
    parts.push(
      `The ${cheaper.name} is ${delta.toFixed(2)} ${cheaper.currency} less than the ${dearer.name}.`,
    );
  }

  const sizeA = sizeToken(a.name);
  const sizeB = sizeToken(b.name);
  if (sizeA && sizeB && sizeA !== sizeB) {
    parts.push(`Sizing differs: the ${a.name} is the ${sizeA} size, the ${b.name} is the ${sizeB}.`);
  } else if (sizeA || sizeB) {
    parts.push(
      `${sizeA ? a.name : b.name} carries the ${sizeA ?? sizeB} size marking — the other is a different cut of the same family.`,
    );
  }

  if (a.collection && b.collection && a.collection !== b.collection) {
    parts.push(`Different lines: ${a.collection} versus ${b.collection}.`);
  }

  parts.push(
    a.inventory > 0 && b.inventory > 0
      ? "Both are in stock today."
      : a.inventory > 0
        ? `Only the ${a.name} is in stock right now.`
        : b.inventory > 0
          ? `Only the ${b.name} is in stock right now.`
          : "Neither is in stock at the moment — both can be watched for a restock.",
  );

  return parts.join(" ");
}

export async function generateMetadata({ params }: ComparePageProps): Promise<Metadata> {
  const { pair } = await params;
  const resolved = await loadPair(pair);
  if (!resolved) return { title: "Comparison not found" };

  const [a, b] = resolved;
  const title = `${a.name} vs ${b.name}`.slice(0, 70);
  const description = diffSummary(a, b).slice(0, 158);

  return {
    title,
    description,
    alternates: { canonical: `/compare/${pair}` },
    openGraph: { title: `${title} | World Coach`, description },
  };
}

function Row({ label, a, b }: { label: string; a: string; b: string }) {
  return (
    <tr className="border-b border-neutral-100 align-top">
      <th
        scope="row"
        className="w-1/3 py-3 pr-4 text-left text-[10.5px] uppercase tracking-[0.14em] text-neutral-500"
      >
        {label}
      </th>
      <td className="py-3 pr-4 text-sm text-ink">{a}</td>
      <td className="py-3 text-sm text-ink">{b}</td>
    </tr>
  );
}

export default async function ComparePage({ params }: ComparePageProps) {
  const { pair } = await params;
  const resolved = await loadPair(pair);
  if (!resolved) notFound();

  const [a, b] = resolved;
  const summary = diffSummary(a, b);

  const siblings = hasDatabase()
    ? await prisma.landingPage
        .findMany({
          where: { status: "LIVE", type: "COMPARE", slug: { not: pair } },
          select: { slug: true, title: true },
          orderBy: { updatedAt: "desc" },
          take: 8,
        })
        .catch(() => [] as { slug: string; title: string }[])
    : [];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: `${a.name} vs ${b.name}`,
    description: summary,
    url: `${BASE}/compare/${pair}`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: 2,
      itemListElement: [a, b].map((product, index) => ({
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "Product",
          name: product.name,
          sku: product.sku ?? product.id,
          image: product.images[0] ? [product.images[0]] : undefined,
          url: `${BASE}/bag/${product.slug}`,
          offers: {
            "@type": "Offer",
            price: Number(product.price),
            priceCurrency: product.currency,
            availability:
              product.inventory > 0
                ? "https://schema.org/InStock"
                : "https://schema.org/OutOfStock",
          },
        },
      })),
    },
  };

  return (
    <main className="mx-auto max-w-[1200px] px-6 py-12 lg:px-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <nav className="text-[10.5px] uppercase tracking-[0.14em] text-muted">
        <Link href="/" className="hover:text-ink">
          Home
        </Link>
        <span className="mx-2">/</span>
        <Link href="/category/women-bags" className="hover:text-ink">
          Bags
        </Link>
        <span className="mx-2">/</span>
        <span className="text-ink">Compare</span>
      </nav>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight lg:text-4xl">
        {a.name} <span className="text-neutral-400">vs</span> {b.name}
      </h1>
      <p className="mt-3 max-w-3xl leading-relaxed text-neutral-600">{summary}</p>

      <div className="mt-10 grid gap-6 sm:grid-cols-2">
        {[a, b].map((product) => (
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
            <h2 className="mt-3 text-sm font-medium">{product.name}</h2>
            <p className="text-sm text-neutral-500">{money(product.price, product.currency)}</p>
          </Link>
        ))}
      </div>

      <h2 className="mt-14 text-[11px] uppercase tracking-[0.18em] text-neutral-500">
        Side by side
      </h2>
      <table className="mt-3 w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-left text-[10.5px] uppercase tracking-[0.14em] text-neutral-500">
            <th className="py-2 pr-4">Attribute</th>
            <th className="py-2 pr-4">{a.name}</th>
            <th className="py-2">{b.name}</th>
          </tr>
        </thead>
        <tbody>
          <Row label="Price" a={money(a.price, a.currency)} b={money(b.price, b.currency)} />
          <Row
            label="Was"
            a={a.compareAtPrice ? money(a.compareAtPrice, a.currency) : "—"}
            b={b.compareAtPrice ? money(b.compareAtPrice, b.currency) : "—"}
          />
          <Row label="Style no." a={a.sku ?? "—"} b={b.sku ?? "—"} />
          <Row label="Collection" a={a.collection ?? "—"} b={b.collection ?? "—"} />
          <Row label="Category" a={a.category} b={b.category} />
          <Row
            label="Size marking"
            a={sizeToken(a.name) ? String(sizeToken(a.name)) : "—"}
            b={sizeToken(b.name) ? String(sizeToken(b.name)) : "—"}
          />
          <Row
            label="Availability"
            a={a.inventory > 0 ? `In stock (${a.inventory})` : "Sold out"}
            b={b.inventory > 0 ? `In stock (${b.inventory})` : "Sold out"}
          />
        </tbody>
      </table>

      <div className="mt-10 flex flex-wrap gap-4">
        {[a, b].map((product) => (
          <Link key={product.id} href={`/bag/${product.slug}`} className="btn-outline">
            View the {product.name}
          </Link>
        ))}
      </div>

      {siblings.length > 0 ? (
        <section className="mt-16 border-t border-neutral-200 pt-8">
          <h2 className="text-[11px] uppercase tracking-[0.18em] text-neutral-500">
            More comparisons
          </h2>
          {/* Internal-link block: every compare page hands equity to eight peers. */}
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {siblings.map((sibling) => (
              <li key={sibling.slug}>
                <Link
                  href={`/compare/${sibling.slug}`}
                  className="text-[13px] text-neutral-600 hover:text-ink"
                >
                  {sibling.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
