import { NextRequest, NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { notifyAdminCustomerPaid } from "@/lib/admin-notifications";
import { formatPrice } from "@/lib/money";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ number: string }> }
) {
  const { number } = await params;
  const email = request.nextUrl.searchParams.get("email")?.trim().toLowerCase() || "";

  if (!email) return NextResponse.json({ error: "Order not found." }, { status: 404 });

  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Order messages are unavailable." },
      { status: 503 }
    );
  }

  try {
    const order = await prisma.order.findUnique({
      where: { number },
      select: { id: true, email: true },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    // Verify email for customer access. Always required.
    if (order.email.toLowerCase() !== email) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    const messages = await prisma.orderMessage.findMany({
      where: { orderId: order.id },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({
      messages: messages.map((msg) => ({
        id: msg.id,
        senderRole: msg.senderRole,
        body: msg.body,
        createdAt: msg.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Error fetching order messages:", error);
    return NextResponse.json(
      { error: "Failed to fetch messages." },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ number: string }> }
) {
  const { number } = await params;

  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Order messages are unavailable." },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const messageBody = typeof body?.body === "string" ? body.body.trim() : "";
    const paid = body?.paid === true;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!messageBody || messageBody.length > 1000) {
      return NextResponse.json(
        { error: "Message must be 1-1000 characters." },
        { status: 400 }
      );
    }

    const order = await prisma.order.findUnique({
      where: { number },
      select: { id: true, email: true, customerName: true, total: true, currency: true, paymentMethod: true, customerPaidAt: true },
    });

    if (!order || order.email.toLowerCase() !== email) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    // Create customer message
    await prisma.orderMessage.create({
      data: {
        orderId: order.id,
        senderRole: "CUSTOMER",
        body: messageBody,
        readByAdmin: false,
        readByCustomer: true,
      },
    });

    // If customer marked as paid, update order and alert staff only on the
    // first transition so repeated taps do not spam the admin.
    if (paid) {
      const firstNotice = !order.customerPaidAt;
      await prisma.order.update({
        where: { id: order.id },
        data: { customerPaidAt: new Date() },
      });
      if (firstNotice) {
        await notifyAdminCustomerPaid({
          number,
          customerName: order.customerName,
          amount: formatPrice(order.total.toNumber(), order.currency),
          method: order.paymentMethod,
          message: messageBody,
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error posting order message:", error);
    return NextResponse.json(
      { error: "Failed to send message." },
      { status: 500 }
    );
  }
}