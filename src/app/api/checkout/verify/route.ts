import { NextRequest, NextResponse } from "next/server";
import { getOrder } from "@/lib/checkout/store";

/**
 * Manual payment status.
 *
 * No provider and no sandbox exists. Only an admin moves an order out of
 * PENDING_PAYMENT via /api/orders/[number]/status. This endpoint reports that
 * state; it never confirms an order itself.
 */
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: NextRequest) {
  const number = request.nextUrl.searchParams.get("order")?.trim() || "";
  if (!number) return NextResponse.json({ error: "Missing order." }, { status: 400, headers: NO_STORE });

  const order = await getOrder(number);
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404, headers: NO_STORE });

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
