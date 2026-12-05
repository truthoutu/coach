import { NextRequest, NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { decryptGiftCardSecret } from "@/lib/gift-cards";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ number: string }> }
) {
  const { number } = await params;
  const email = request.nextUrl.searchParams.get("email")?.trim() || "";

  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Order tracking is unavailable." },
      { status: 503 }
    );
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

    // Verify email if provided (for customer access)
    if (email && order.email.toLowerCase() !== email.toLowerCase()) {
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