import { NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { getOrder, updateMemoryOrder, appendMemoryMessage } from "@/lib/checkout/store";
import { appendOrderMessage, hasOrderMessages } from "@/lib/checkout/messages";
import { notifyEmail } from "@/lib/push/messaging";
import { adminPassword } from "@/lib/adminAuth";
import { isAdminAuthorized } from "@/lib/admin-session";
/**
 * Node.js runtime: this route reads the order from Prisma and calls
 * `firebase-admin`, neither of which can run on Edge.
 */
export const runtime = "nodejs";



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

/**
 * Customer-facing copy for each fulfilment step.
 *
 * This is the one place in the app that turns an order transition into a push,
 * and it goes through `notifyEmail` — the browsers the customer linked to this
 * order's address, never a broadcast. `kind: "TRANSACTIONAL"` is what makes the
 * message urgent (it may wake a sleeping device); announcements do not.
 */
const STATUS_PUSH: Record<FulfilmentStatus, { title: string; body: string }> = {
  CONFIRMED: { title: "Payment confirmed", body: "is confirmed and is being prepared." },
  PROCESSING: { title: "Order in progress", body: "is being packed." },
  SHIPPED: { title: "Your order has shipped", body: "is on its way." },
  DELIVERED: { title: "Order delivered", body: "has been delivered. Thank you." },
  CANCELLED: { title: "Order cancelled", body: "has been cancelled. Reply to this order if that is a surprise." },
};

/**
 * Never throws and never fails the status change: a customer who can still see
 * the new status on the tracker must not lose that because FCM hiccuped.
 */
async function pushStatusChange(
  order: { number: string; email: string },
  status: FulfilmentStatus,
): Promise<void> {
  const copy = STATUS_PUSH[status];
  if (!copy) return;
  try {
    await notifyEmail(order.email, {
      title: copy.title,
      body: `Order ${order.number} ${copy.body}`,
      url: `/checkout?order=${encodeURIComponent(order.number)}`,
      tag: `order:${order.number}:${status}`,
      kind: "TRANSACTIONAL",
    });
  } catch (error) {
    console.error("order status push failed", order.number, error);
  }
}

export async function PATCH(request: Request, { params }: RouteParams) {
  const password = adminPassword();
  if (!password || !isAdminAuthorized(request.headers, password)) {
    return NextResponse.json({ error: "Administrator sign-in required." }, {
      status: 401,
      headers: { ...NO_STORE, "WWW-Authenticate": 'Basic realm="Store administration", charset="UTF-8"' },
    });
  }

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
      select: { id: true, number: true, email: true, paymentMethod: true, status: true },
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

      if (status === "CONFIRMED") {
        // The order thread is the durable record; the push is the notification.
        // `pushStatusChange` below already delivers "Payment confirmed" for this
        // exact transition, so this call is thread-only. It used to also push,
        // with a fresh timestamp tag — which meant the customer's phone buzzed
        // twice, with two different bodies, for one confirmation.
        const confirmBody = `Order ${order.number} is confirmed. Thank you — your payment has been verified and your order is being prepared. You can follow every update here.`;
        if (hasDatabase() && await hasOrderMessages()) {
          await appendOrderMessage(prisma, order.id, "ADMIN", confirmBody);
        }
      }

      await pushStatusChange(order, status);
      return NextResponse.json({ order: updated }, { headers: NO_STORE });
    }

    const requested = typeof body?.status === "string" ? body.status.toUpperCase() : "";
    if ((FULFILMENT_STATUSES as readonly string[]).includes(requested)) {
      const updated = await prisma.order.update({
        where: { id: order.id },
        data: { status: requested as FulfilmentStatus },
        select: { number: true, status: true, customerPaidAt: true },
      });
      await pushStatusChange(order, requested as FulfilmentStatus);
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
