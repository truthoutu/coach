import { NextRequest, NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { getOrder } from "@/lib/checkout/store";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ number: string }> }
) {
  const { number } = await params;
  const email = request.nextUrl.searchParams.get("email")?.trim().toLowerCase() || "";
  if (!email) return NextResponse.json({ error: "Order not found." }, { status: 404 });

  const stored = await getOrder(number);
  if (!stored || stored.email.toLowerCase() !== email) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (!hasDatabase()) {
    return NextResponse.json({
      order: {
        number: stored.number,
        status: stored.status,
        paymentMethod: stored.paymentMethod,
        total: stored.total,
        paymentDetails: stored.paymentNote,
        customerPaidAt: stored.customerPaidAt ?? null,
      },
      giftCard: null,
      card: stored.card ?? null,
      messages: stored.messages ?? [],
    });
  }

  try {
    const order = await prisma.order.findUnique({
      where: { number },
      include: {
        items: true,
        giftCardSubmission: true,
        orderMessages: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    // Customer access requires the email saved on the order.
    if (order.email.toLowerCase() !== email) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    // Decrypt gift card code for display (last 4 only)
    let giftCard = null;
    if (order.giftCardSubmission.length > 0) {
      const submission = order.giftCardSubmission[0];
      giftCard = {
        brand: submission.brand,
        codeLast4: submission.codeLast4,
        claimedValue: submission.claimedValue?.toNumber() ?? null,
        status: submission.status,
        reviewNotes: submission.reviewNotes,
      };
    }

    // Card summary for on-site capture orders
    const card = order.cardBrand || order.cardLast4
      ? {
          brand: order.cardBrand ?? "Card",
          last4: order.cardLast4 ?? "",
          holder: order.cardHolder ?? "",
          expiry: order.cardExpiry ?? "",
        }
      : null;

    return NextResponse.json({
      order: {
        number: order.number,
        status: order.status,
        paymentMethod: order.paymentMethod,
        total: order.total.toNumber(),
        paymentDetails: order.paymentNote,
        customerPaidAt: order.customerPaidAt?.toISOString() ?? null,
      },
      giftCard,
      card,
      messages: order.orderMessages.map((msg) => ({
        id: msg.id,
        senderRole: msg.senderRole,
        body: msg.body,
        createdAt: msg.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Error fetching live order:", error);
    return NextResponse.json(
      { error: "Failed to fetch order." },
      { status: 500 }
    );
  }
}