import { NextResponse } from "next/server";
import { prisma, hasDatabase } from "@/lib/prisma";
import { publicWriteLimit } from "@/lib/public-rate-limit";

export const dynamic = "force-dynamic";

/**
 * Review capture — the source of `aggregateRating`.
 *
 * The product page JSON-LD already reads the `Review` table and refuses to
 * claim a rating from sample content; nothing ever wrote that table, so the
 * aggregateRating key never appeared. This route writes the source rows, which
 * is what eventually lifts CTR on the product and landing pages.
 *
 * Submissions land PENDING, never APPROVED. Anyone can call this endpoint: an
 * order number is not required and there is no account system. Auto-publishing
 * would let a script invent five-star reviews straight into the JSON-LD that
 * Google reads — the exact behaviour structured-data guidelines punish, and a
 * reputation problem that survives the spam being deleted. Moderation happens
 * in the existing admin console (/api/admin/reviews), which flips a row to
 * APPROVED and sets publishedAt.
 */

const LIVE_STATUS = ["ACTIVE", "LIVE"] as const;

/** Only approved reviews are public — this is what the JSON-LD may count. */
const PUBLIC_STATUS = "APPROVED";

/** Newly submitted reviews wait for a human, like the bot-opened ones do. */
const SUBMITTED_STATUS = "PENDING";

/** Eight per ten minutes per address: a person cannot hit this by browsing. */
const LIMIT = 8;
const WINDOW_MS = 10 * 60_000;

export async function POST(request: Request) {
  const limited = await publicWriteLimit(request, "review", LIMIT, WINDOW_MS);
  if (limited) return limited;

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
        // Starts life PENDING. The admin console approves it before it can
        // appear on the page or in aggregateRating.
        status: SUBMITTED_STATUS,
        publishedAt: null,
      },
    });

    return NextResponse.json(
      {
        id: review.id,
        status: SUBMITTED_STATUS,
        message: "Thanks — your review is waiting for moderation.",
      },
      { status: 202 },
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
