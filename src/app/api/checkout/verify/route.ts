import { NextRequest, NextResponse } from "next/server";
import { getOrder } from "@/lib/checkout/store";
import { hasOrderAccess } from "@/lib/checkout/order-access";

/**
 * Manual payment status.
 *
 * No provider and no sandbox exists. Only an admin moves an order out of
 * PENDING_PAYMENT via /api/orders/[number]/status. This endpoint reports that
 * state; it never confirms an order itself.
 *
 * ACCESS CONTROL — this used to return the full order (email, phone, both
 * addresses, items, totals) to anyone holding the order number. Numbers are
 * `COACH-<base36 of Date.now()><4 digits>`: given an approximate order date only
 * 9,000 tails remain, and the confirmation URL prints the answer anyway.
 *
 * Two ways in, mirroring the sibling order routes:
 *   - the signed cookie issued by checkout, for the confirmation page; or
 *   - the address saved on the order, for a tracker link that carries `email`.
 *
 * Either way an unauthorised caller gets the same 404 as a missing order, so
 * this endpoint cannot be used to enumerate which order numbers exist.
 */
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: NextRequest) {
  const number = request.nextUrl.searchParams.get("order")?.trim() || "";
  if (!number) return NextResponse.json({ error: "Missing order." }, { status: 400, headers: NO_STORE });

  const order = await getOrder(number);
  // One 404 for "no such order" and "not yours" — no existence oracle.
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404, headers: NO_STORE });

  const claimedEmail = request.nextUrl.searchParams.get("email")?.trim().toLowerCase() || "";
  const authorised =
    hasOrderAccess(request, number) ||
    (Boolean(claimedEmail) && order.email.toLowerCase() === claimedEmail);
  if (!authorised) {
    return NextResponse.json({ error: "Order not found." }, { status: 404, headers: NO_STORE });
  }

  const paid = ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"].includes(order.status);
  return NextResponse.json(
    {
      status: paid ? "paid" : "pending",
      order: {
        number: order.number,
        status: order.status,
        total: order.total,
        currency: order.currency,
        email: order.email,
        customerName: order.customerName,
        items: order.items,
        itemsTotal: order.itemsTotal,
        shippingCost: order.shippingCost,
        discountTotal: order.discountTotal,
        deliveryLabel: order.deliveryLabel,
        deliveryEstimate: order.deliveryEstimate,
        billing: order.billing,
        delivery: order.delivery,
        createdAt: order.createdAt,
      },
    },
    { headers: NO_STORE },
  );
}
