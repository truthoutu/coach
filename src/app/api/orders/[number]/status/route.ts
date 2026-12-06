import { NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { getOrder, updateMemoryOrder } from "@/lib/checkout/store";

/**
 * Staff actions on one order — the other half of a manual payment.
 *
 * The shopper sends money to the merchant account and taps "I have paid"
 * (`Order.customerPaidAt`). Nothing is confirmed automatically, so a human has
 * to record the outcome here:
 *
 *   { action: "confirm" } → CONFIRMED, and a pending gift-card submission on
 *                           the same order is marked VERIFIED (confirming the
 *                           money implies the card checked out).
 *   { action: "cancel" }  → CANCELLED.
 *   { status: "SHIPPED" } → any later status from the fulfilment ladder.
 *
 * Like the rest of the admin API this is unauthenticated; the dashboard is
 * protected in front of it.
 */
export const dynamic = "force-dynamic";

type RouteParams = { params: Promise<{ number: string }> };

const FULFILMENT_STATUSES = ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"] as const;
type FulfilmentStatus = (typeof FULFILMENT_STATUSES)[number];

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function PATCH(request: Request, { params }: RouteParams) {
  const { number } = await params;
  const body = await request.json().catch(() => ({}));
  const action = typeof body?.action === "string" ? body.action : "";
  const requested = typeof body?.status === "string" ? body.status.toUpperCase() : "";

  if (!hasDatabase()) {
    const stored = await getOrder(number);
    if (!stored) return NextResponse.json({ error: "Order not found." }, { status: 404, headers: NO_STORE });
    const next: FulfilmentStatus | null =
      action === "confirm" ? "CONFIRMED" : action === "cancel" ? "CANCELLED"
        : (FULFILMENT_STATUSES as readonly string[]).includes(requested) ? requested as FulfilmentStatus : null;
    if (!next) {
      return NextResponse.json(
        { error: "Use action 'confirm', 'cancel', or a valid status." },
        { status: 400, headers: NO_STORE },
      );
    }
    const updated = updateMemoryOrder(number, { status: next });
    if (!updated) return NextResponse.json({ error: "Order not found." }, { status: 404, headers: NO_STORE });
    const { cardCipher: _cipher, ...safeOrder } = updated;
    return NextResponse.json({ order: safeOrder }, { headers: NO_STORE });
  }

  try {
    const order = await prisma.order.findUnique({
      where: { number },
      select: { id: true, number: true, paymentMethod: true, status: true },
    });
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404, headers: NO_STORE });
    }

    if (action === "confirm" || action === "cancel") {
      const status: FulfilmentStatus = action === "confirm" ? "CONFIRMED" : "CANCELLED";
      const updated = await prisma.order.update({
        where: { id: order.id },
        data: { status },
        select: { number: true, status: true, customerPaidAt: true },
      });

      if (status === "CONFIRMED" && order.paymentMethod === "GIFT_CARD") {
        await prisma.giftCardSubmission.updateMany({
          where: { orderId: order.id, status: "SUBMITTED" },
          data: { status: "VERIFIED" },
        });
      }

      return NextResponse.json({ order: updated }, { headers: NO_STORE });
    }

    const requested = typeof body?.status === "string" ? body.status.toUpperCase() : "";
    if ((FULFILMENT_STATUSES as readonly string[]).includes(requested)) {
      const updated = await prisma.order.update({
        where: { id: order.id },
        data: { status: requested as FulfilmentStatus },
        select: { number: true, status: true, customerPaidAt: true },
      });
      return NextResponse.json({ order: updated }, { headers: NO_STORE });
    }

    return NextResponse.json(
      { error: "Use action 'confirm', 'cancel', or a valid status." },
      { status: 400, headers: NO_STORE },
    );
  } catch (error) {
    console.error("Could not update order", number, error);
    return NextResponse.json(
      { error: "Could not update the order. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
