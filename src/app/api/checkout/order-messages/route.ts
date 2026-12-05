import { NextRequest } from "next/server";
import { orderConversation } from "@/lib/checkout/messages";
import { retrievePaymentSession } from "@/lib/payments";

async function handle(request: NextRequest) {
  const number = request.nextUrl.searchParams.get("order");
  if (!number) return Response.json({ error: "Missing order." }, { status: 400 });
  const id = request.cookies.get("checkout_tracking")?.value;
  const session = id ? await retrievePaymentSession(id).catch(() => null) : null;
  if (!session || session.orderNumber !== number) return Response.json({ error: "Order unavailable." }, { status: 403 });
  return orderConversation(request, number, "CUSTOMER");
}

export { handle as GET, handle as POST };
