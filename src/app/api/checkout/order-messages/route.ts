import { NextRequest } from "next/server";
import { orderConversation } from "@/lib/checkout/messages";
import { getOrder } from "@/lib/checkout/store";
import { retrievePaymentSession } from "@/lib/payments";
import { hasOrderAccess } from "@/lib/checkout/order-access";

/**
 * The customer's side of an order conversation.
 *
 * Three ways to prove the caller owns the order:
 *
 *   1. The signed cookie issued by checkout (the normal path — the confirmation
 *      page is sent here by the redirect).
 *   2. The address stored on the order, for a tracker link carrying `email`.
 *   3. A provider payment session tied to this number and echoed back as the
 *      `checkout_tracking` cookie.
 *
 * Path 3 used to be the *only* check. That cookie is never set anywhere in this
 * app, and manual payments have no provider session, so every customer request
 * to this route returned 403 — the order thread was unreachable from the
 * storefront. Keeping it as an option is harmless; treating it as the only
 * option was the bug.
 *
 * The signed cookie is primary: it is minted when the order is created, needs
 * no new secret, and cannot be guessed from an order number.
 */
async function handle(request: NextRequest) {
  const number = request.nextUrl.searchParams.get("order");
  if (!number) return Response.json({ error: "Missing order." }, { status: 400 });

  if (hasOrderAccess(request, number)) {
    return orderConversation(request, number, "CUSTOMER");
  }

  const claimedEmail = request.nextUrl.searchParams.get("email")?.trim().toLowerCase() || "";
  if (claimedEmail) {
    const order = await getOrder(number);
    if (order && order.email.toLowerCase() === claimedEmail) {
      return orderConversation(request, number, "CUSTOMER");
    }
  }

  const id = request.cookies.get("checkout_tracking")?.value;
  const session = id ? await retrievePaymentSession(id).catch(() => null) : null;
  if (session && session.orderNumber === number) {
    return orderConversation(request, number, "CUSTOMER");
  }

  // Deliberately the same answer for "no order" and "not yours".
  return Response.json({ error: "Order unavailable." }, { status: 403 });
}

export { handle as GET, handle as POST };
