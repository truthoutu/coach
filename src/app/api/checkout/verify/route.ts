import { NextRequest, NextResponse } from "next/server";
import { getOrder, markOrderConfirmed } from "@/lib/checkout/store";
import { retrievePaymentSession } from "@/lib/payments";

/**
 * Verifies a payment and, only then, confirms the order.
 *
 * This is the single place an order moves out of `PENDING_PAYMENT`. It reads the
 * session back from the provider (Stripe or the local sandbox) and refuses to
 * show confirmation unless the provider reports the session as paid. The order
 * amount the provider charged is cross-checked against the amount this server
 * priced, so a tampered redirect cannot surface a cheaper confirmation.
 */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("session_id")?.trim() || request.cookies.get("checkout_tracking")?.value || "";
  const provider = url.searchParams.get("provider")?.trim() ?? null;

  if (!sessionId) {
    return NextResponse.json({ error: "Missing payment session." }, { status: 400, headers: NO_STORE });
  }

  let session;
  try {
    session = await retrievePaymentSession(sessionId, provider);
  } catch (error) {
    console.error("Could not retrieve payment session", sessionId, error);
    return NextResponse.json(
      { error: "We couldn't verify your payment just now. Please contact our team." },
      { status: 502, headers: NO_STORE },
    );
  }

  if (session.state !== "paid") {
    return NextResponse.json(
      { status: session.state, orderNumber: session.orderNumber },
      { status: 200, headers: NO_STORE },
    );
  }

  const orderNumber = session.orderNumber;
  if (!orderNumber) {
    return NextResponse.json(
      { error: "Payment received but the order could not be identified." },
      { status: 409, headers: NO_STORE },
    );
  }

  const order = await getOrder(orderNumber);
  if (!order) {
    return NextResponse.json(
      { error: "We couldn't find the order for that payment. Please contact our team." },
      { status: 404, headers: NO_STORE },
    );
  }

  // The provider charged a different amount than we priced → flag for review
  // rather than silently confirming a mismatched order.
  const amountMatches =
    typeof session.amountTotal === "number" &&
    Math.abs(session.amountTotal - order.total) < 0.01;
  const currencyMatches =
    !session.currency || session.currency.toUpperCase() === order.currency.toUpperCase();

  if (!amountMatches || !currencyMatches) {
    console.warn("Payment amount mismatch", {
      orderNumber,
      expected: order.total,
      charged: session.amountTotal,
      currency: session.currency,
    });
    return NextResponse.json(
      {
        error: "We've received your payment and are reviewing the amount before confirming. Please contact our team.",
        status: "review",
        orderNumber,
        total: order.total,
      },
      { status: 200, headers: NO_STORE },
    );
  }

  if (order.status === "PENDING_PAYMENT") await markOrderConfirmed(orderNumber);

  return NextResponse.json(
    {
      status: "paid",
      order: {
        number: order.number,
        status: order.status === "PENDING_PAYMENT" ? "CONFIRMED" : order.status,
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
