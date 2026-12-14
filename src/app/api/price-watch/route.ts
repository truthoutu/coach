import { NextResponse } from "next/server";
import { publicWriteLimit } from "@/lib/public-rate-limit";
import { prisma, hasDatabase } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Price-drop watch — the input side of the Closer bot.
 *
 * `PriceWatch` existed with no writer: the worker's price-drop loop was
 * querying a table nothing ever filled. This is that writer. One row per
 * (product, email, threshold); the worker flips `notified` when a snapshot
 * lands at or below the threshold.
 */

const LIVE_STATUS = ["ACTIVE", "LIVE"] as const;
const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;

async function resolveProduct(input: { productId?: string; slug?: string }) {
  const where = input.productId
    ? { id: input.productId }
    : input.slug
      ? { slug: input.slug }
      : null;
  if (!where) return null;
  return prisma.product.findFirst({
    where: { ...where, status: { in: [...LIVE_STATUS] } },
    select: { id: true, name: true, price: true, currency: true, slug: true },
  });
}

export async function POST(request: Request) {
  const limited = await publicWriteLimit(request, "price-watch", 10, 10 * 60_000);
  if (limited) return limited;

  try {
    const body = await request.json();
    const email = String(body?.email ?? "").trim().toLowerCase();
    const productId = body?.productId ? String(body.productId) : undefined;
    const slug = body?.slug ? String(body.slug) : undefined;
    const rawThreshold = String(body?.threshold ?? "").replace(/[^0-9.]/g, "");

    if (!email.includes("@") || email.length < 5) {
      return NextResponse.json({ error: "a valid email is required" }, { status: 400 });
    }
    if (rawThreshold && !PRICE_PATTERN.test(rawThreshold)) {
      return NextResponse.json({ error: "threshold must be a number" }, { status: 400 });
    }
    if (!hasDatabase()) {
      return NextResponse.json({ ok: true, stored: false }, { status: 202 });
    }

    const product = await resolveProduct({ productId, slug });
    if (!product) {
      return NextResponse.json({ error: "product not found" }, { status: 404 });
    }

    const current = Number(product.price);
    // No number given: watch for any drop below today's price.
    const threshold = rawThreshold ? Number(rawThreshold) : Math.floor(current);
    if (!Number.isFinite(threshold) || threshold <= 0) {
      return NextResponse.json({ error: "threshold must be greater than zero" }, { status: 400 });
    }

    const existing = await prisma.priceWatch.findFirst({
      where: { productId: product.id, email, threshold, notified: false },
    });
    if (existing) {
      return NextResponse.json({ id: existing.id, product, threshold, reused: true }, { status: 200 });
    }

    const watch = await prisma.priceWatch.create({
      data: { productId: product.id, email, threshold },
    });

    return NextResponse.json(
      { id: watch.id, product, threshold, watchers: await countWatchers(product.id) },
      { status: 201 },
    );
  } catch (error) {
    console.error("price watch failed:", error);
    return NextResponse.json({ error: "Failed to save watch" }, { status: 500 });
  }
}

async function countWatchers(productId: string): Promise<number> {
  return prisma.priceWatch
    .count({ where: { productId, notified: false } })
    .catch(() => 0);
}

/** GET /api/price-watch?productId=… — how many people are waiting on it. */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId");
    const slug = searchParams.get("slug");
    if (!productId && !slug) {
      return NextResponse.json({ error: "productId or slug is required" }, { status: 400 });
    }
    if (!hasDatabase()) return NextResponse.json({ watchers: 0 });

    const product = await resolveProduct({ productId: productId ?? undefined, slug: slug ?? undefined });
    if (!product) return NextResponse.json({ error: "product not found" }, { status: 404 });

    return NextResponse.json({ productId: product.id, watchers: await countWatchers(product.id) });
  } catch (error) {
    console.error("price watch read failed:", error);
    return NextResponse.json({ error: "Failed to read watches" }, { status: 500 });
  }
}
