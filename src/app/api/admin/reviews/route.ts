import { NextResponse } from "next/server";
import { prisma, hasDatabase } from "@/lib/prisma";
import { adminGuard } from "@/lib/agentAuth";

/**
 * Review moderation for Amplifier (bot 8).
 *
 * Both sources land `PENDING`: Amplifier opens a row from every delivered order
 * so the customer has something to answer, and visitors submit through
 * `/api/reviews`. Nothing reaches the public page or the `aggregateRating`
 * JSON-LD until an admin approves it here. Rejecting flips a row to `REJECTED`
 * and keeps it out of the rating permanently.
 */
export const dynamic = "force-dynamic";

const STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;

export async function GET(request: Request) {
  const denied = adminGuard(request);
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const requested = searchParams.get("status") ?? "PENDING";
  if (!STATUSES.includes(requested as (typeof STATUSES)[number])) {
    return NextResponse.json({ error: "unsupported status" }, { status: 400 });
  }
  if (!hasDatabase()) {
    return NextResponse.json({ reviews: [], count: 0, status: requested });
  }

  try {
    const reviews = await prisma.review.findMany({
      where: { status: requested },
      include: { product: { select: { id: true, name: true, slug: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ reviews, count: reviews.length, status: requested });
  } catch (error) {
    console.error("review moderation read failed:", error);
    return NextResponse.json({ error: "Failed to fetch reviews" }, { status: 500 });
  }
}

/** PATCH /api/admin/reviews — body: `{ reviewId: string, action: "approve" | "reject" }`. */
export async function PATCH(request: Request) {
  const denied = adminGuard(request);
  if (denied) return denied;

  try {
    const body = await request.json();
    const reviewId = body?.reviewId ? String(body.reviewId) : "";
    const action = String(body?.action ?? "");

    if (!reviewId || !["approve", "reject"].includes(action)) {
      return NextResponse.json({ error: "reviewId and action are required" }, { status: 400 });
    }
    if (!hasDatabase()) {
      return NextResponse.json({ ok: true, stored: false }, { status: 202 });
    }

    const approved = action === "approve";
    const updated = await prisma.review.update({
      where: { id: reviewId },
      data: {
        status: approved ? "APPROVED" : "REJECTED",
        publishedAt: approved ? new Date() : null,
      },
      select: { id: true, status: true },
    });

    return NextResponse.json({
      success: true,
      reviewId: updated.id,
      status: updated.status,
      message: approved ? "Review approved" : "Review rejected",
    });
  } catch (error) {
    console.error("review moderation update failed:", error);
    return NextResponse.json({ error: "Failed to update review" }, { status: 500 });
  }
}
