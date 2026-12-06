import { NextRequest, NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { decryptCardDetails, validateCardDetails } from "@/lib/payments/card-vault";
import type { CardInput } from "@/lib/checkout/card";

export const dynamic = "force-dynamic";

/**
 * GET /api/orders/:number/card — returns the encrypted card cipher for an order.
 *
 * Used by the admin page to show "Visa ···· 4242" and offer "Reveal full card"
 * which decrypts the cipher in a separate call. The cipher never leaves the
 * server in a list view.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ number: string }> }
) {
  const { number } = await params;

  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Card lookup is unavailable." },
      { status: 503 }
    );
  }

  try {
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

    if (!order) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    if (order.paymentMethod !== "CARD") {
      return NextResponse.json(
        { error: "This order was not paid with a card." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      card: {
        brand: order.cardBrand ?? "Card",
        last4: order.cardLast4 ?? "",
        holder: order.cardHolder ?? "",
        expiry: order.cardExpiry ?? "",
        cipher: order.cardCipher,
      },
    });
  } catch (error) {
    console.error("Error fetching card cipher:", error);
    return NextResponse.json(
      { error: "Failed to fetch card details." },
      { status: 500 }
    );
  }
}