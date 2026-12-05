import { NextRequest, NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { validateGiftCardSubmission, encryptGiftCardSecret, last4OfCode } from "@/lib/gift-cards";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ number: string }> }
) {
  const { number } = await params;

  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Gift card submission is unavailable." },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const giftCardInput = body?.giftCard ?? {};

    if (!email) {
      return NextResponse.json(
        { error: "Email is required." },
        { status: 400 }
      );
    }

    const order = await prisma.order.findUnique({
      where: { number },
      select: { id: true, email: true, status: true, giftCardSubmission: true },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    // Verify email
    if (order.email.toLowerCase() !== email.toLowerCase()) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    // Only allow retry for rejected gift cards
    const existingSubmission = order.giftCardSubmission[0];
    if (!existingSubmission || existingSubmission.status !== "REJECTED") {
      return NextResponse.json(
        { error: "Gift card retry not allowed for this order." },
        { status: 400 }
      );
    }

    const validation = validateGiftCardSubmission(giftCardInput);
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400 }
      );
    }

    // Replace the rejected submission with new one
    await prisma.$transaction(async (tx) => {
      // Update existing submission
      await tx.giftCardSubmission.update({
        where: { id: existingSubmission.id },
        data: {
          brand: validation.brand!,
          codeEncrypted: encryptGiftCardSecret(validation.code!),
          codeLast4: last4OfCode(validation.code!),
          pinEncrypted: validation.pin ? encryptGiftCardSecret(validation.pin) : null,
          claimedValue: validation.claimedValue ?? null,
          status: "SUBMITTED",
          reviewNotes: null,
        },
      });

      // Add message to thread
      await tx.orderMessage.create({
        data: {
          orderId: order.id,
          senderRole: "CUSTOMER",
          body: `🎁 Gift card retry: ${validation.brand} •••• ${last4OfCode(validation.code!)} — please verify.`,
          readByAdmin: false,
          readByCustomer: true,
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error submitting gift card retry:", error);
    return NextResponse.json(
      { error: "Failed to submit gift card." },
      { status: 500 }
    );
  }
}