import { NextRequest } from "next/server";
import { orderConversation } from "@/lib/checkout/messages";

async function handle(request: NextRequest) {
  const number = request.nextUrl.searchParams.get("order");
  if (!number) return Response.json({ error: "Missing order." }, { status: 400 });
  return orderConversation(request, number, "ADMIN");
}

export { handle as GET, handle as POST };
