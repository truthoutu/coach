import { NextRequest, NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { getOrder } from "@/lib/checkout/store";
import { decryptCardDetails } from "@/lib/payments/card-vault";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/orders/:number/card — decrypts and returns the full card
 * details for one order. Only called from admin after "Reveal full card".
 * The cipher is never returned by a list endpoint or logged.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ number: string }> }
) {
  const { number } = await params;

  try {
    if (!hasDatabase()) {
      const order = await getOrder(number);
      if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
      if (order.paymentMethod !== "CARD" || !order.cardCipher || !order.card) {
        return NextResponse.json({ error: "Card details are not available for this order." }, { status: 404 });
      }
      const secret = decryptCardDetails(order.cardCipher);
      return NextResponse.json({ card: { ...order.card, ...secret } });
    }

    const order = await prisma.order.findUnique({
      where: { number },
      select: {
        cardCipher: true,
        cardBrand: true,
        cardLast4: true,
        cardHolder: true,
        cardExpiry: true,
        paymentMethod: true,
      },
    });

    if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    if (order.paymentMethod !== "CARD" || !order.cardCipher) {
      return NextResponse.json({ error: "Card details are not available for this order." }, { status: 404 });
    }

    const decrypted = decryptCardDetails(order.cardCipher);
    return NextResponse.json({
      card: {
        brand: order.cardBrand ?? "Card",
        last4: order.cardLast4 ?? "",
        holder: order.cardHolder ?? "",
        expiry: order.cardExpiry ?? "",
        ...decrypted,
      },
    });
  } catch (error) {
    console.error("Error decrypting card details:", error);
    return NextResponse.json({ error: "Failed to decrypt card details." }, { status: 500 });
  }
}
