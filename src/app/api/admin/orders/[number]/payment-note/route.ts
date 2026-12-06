import { NextRequest, NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { appendMemoryMessage, getOrder, updateMemoryOrder } from "@/lib/checkout/store";
import { appendOrderMessage, hasOrderMessages } from "@/lib/checkout/messages";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/admin/orders/:number/payment-note — updates the buyer-facing
 * instructions and posts the same text into the order thread so the tracker
 * shows it within its 4 s polling interval.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ number: string }> }
) {
  const { number } = await params;
  const headers = { "Cache-Control": "no-store" } as const;
  const body = await request.json().catch(() => null);
  const paymentNote = typeof body?.paymentNote === "string" ? body.paymentNote.trim() : "";
  const alsoMessage = body?.alsoMessage === true;

  if (!paymentNote || paymentNote.length > 2000) {
    return NextResponse.json({ error: "Payment note must be 1-2,000 characters." }, { status: 400, headers });
  }

  try {
    if (!hasDatabase()) {
      const updated = updateMemoryOrder(number, { paymentNote });
      if (!updated) return NextResponse.json({ error: "Order not found." }, { status: 404, headers });
      if (alsoMessage) appendMemoryMessage(number, "ADMIN", `Payment instructions: ${paymentNote}`);
      return NextResponse.json({ success: true, paymentNote: updated.paymentNote }, { headers });
    }

    const order = await prisma.order.findUnique({
      where: { number },
      select: { id: true, paymentNote: true },
    });
    if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404, headers });

    const updated = await prisma.order.update({
      where: { number },
      data: { paymentNote },
      select: { paymentNote: true },
    });

    if (alsoMessage && await hasOrderMessages()) {
      await appendOrderMessage(prisma, order.id, "ADMIN", `Payment instructions: ${paymentNote}`);
    }

    return NextResponse.json({ success: true, paymentNote: updated.paymentNote }, { headers });
  } catch (error) {
    console.error("Error updating payment note:", error);
    return NextResponse.json({ error: "Failed to update payment note." }, { status: 500, headers });
  }
}
