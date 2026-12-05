import { NextResponse } from "next/server";
import { prisma, hasDatabase } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Review capture — the source of `aggregateRating`.
 *
 * The product page JSON-LD already reads the `Review` table and refuses to
 * claim a rating from sample content; nothing ever wrote that table, so the
 * aggregateRating key never appeared. This route writes it, which is what
 * lifts CTR on the product and landing pages the other bots generate.
 */

const LIVE_STATUS = ["ACTIVE", "LIVE"] as const;

/** Only approved reviews are public — this is what the JSON-LD may count. */
const PUBLIC_STATUS = "APPROVED";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const productId = body?.productId ? String(body.productId) : "";
    const author = String(body?.author ?? "").trim().slice(0, 60);
    const text = String(body?.body ?? "").trim().slice(0, 1500);
    const rating = Number(body?.rating);

    if (!productId) return NextResponse.json({ error: "productId is required" }, { status: 400 });
    if (!author) return NextResponse.json({ error: "a name is required" }, { status: 400 });
    if (!text || text.length < 8) {
      return NextResponse.json({ error: "a short review is required" }, { status: 400 });
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ error: "rating must be 1–5" }, { status: 400 });
    }
    if (!hasDatabase()) {
      return NextResponse.json({ ok: true, stored: false }, { status: 202 });
    }

    const product = await prisma.product.findFirst({
      where: { id: productId, status: { in: [...LIVE_STATUS] } },
      select: { id: true },
    });
    if (!product) return NextResponse.json({ error: "product not found" }, { status: 404 });

    const review = await prisma.review.create({
      data: {
        productId: product.id,
        author,
        rating,
        body: text,
        // Submitted on the product page, so it starts life approved; an admin
        // can still reject it from /api/admin/reviews later.
        status: PUBLIC_STATUS,
        publishedAt: new Date(),
      },
    });

    const summary = await prisma.review.aggregate({
      where: { productId: product.id, status: PUBLIC_STATUS },
      _avg: { rating: true },
      _count: { _all: true },
    });

    return NextResponse.json(
      {
        id: review.id,
        summary: {
          average: Number((summary._avg.rating ?? 0).toFixed(1)),
          count: summary._count._all,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("review create failed:", error);
    return NextResponse.json({ error: "Failed to save review" }, { status: 500 });
  }
}

/** GET /api/reviews?productId=… — published reviews, newest first. */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId");
    if (!productId) return NextResponse.json({ error: "productId is required" }, { status: 400 });
    if (!hasDatabase()) return NextResponse.json({ reviews: [] });

    const reviews = await prisma.review.findMany({
      where: { productId, status: PUBLIC_STATUS },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, author: true, rating: true, body: true, createdAt: true },
    });

    return NextResponse.json({
      reviews: reviews.map((review) => ({
        id: review.id,
        author: review.author,
        rating: review.rating,
        body: review.body,
        date: review.createdAt.toISOString().slice(0, 10),
      })),
    });
  } catch (error) {
    console.error("review read failed:", error);
    return NextResponse.json({ error: "Failed to read reviews" }, { status: 500 });
  }
}
