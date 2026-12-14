import { NextResponse } from "next/server";
import { publicWriteLimit } from "@/lib/public-rate-limit";
import { prisma, hasDatabase } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Cart capture for the Closer bot.
 *
 * The shopper's cart lives in localStorage (`CartContext`), so the server has
 * never seen an abandoned cart. The moment we learn an email we create a
 * CartLead; the worker walks it through the 1h / 24h / 72h ladder.
 */
export async function POST(request: Request) {
  const limited = await publicWriteLimit(request, "cart-lead", 10, 10 * 60_000);
  if (limited) return limited;

  try {
    const body = await request.json();
    const email = String(body?.email ?? "").trim().toLowerCase();

    if (!email.includes("@") || email.length < 5) {
      return NextResponse.json({ error: "a valid email is required" }, { status: 400 });
    }
    if (!hasDatabase()) {
      return NextResponse.json({ ok: true, stored: false }, { status: 202 });
    }

    const items = Array.isArray(body?.items) ? body.items.slice(0, 50) : [];

    // One open lead per email: re-capturing must not fork the ladder.
    const open = await prisma.cartLead.findFirst({
      where: { email, recovered: false, stage: { lt: 3 } },
      orderBy: { createdAt: "desc" },
    });

    if (open) {
      const updated = await prisma.cartLead.update({
        where: { id: open.id },
        data: { items },
      });
      return NextResponse.json({ id: updated.id, reused: true }, { status: 200 });
    }

    const lead = await prisma.cartLead.create({ data: { email, items } });
    return NextResponse.json({ id: lead.id }, { status: 201 });
  } catch (error) {
    console.error("cart lead failed:", error);
    return NextResponse.json({ error: "Failed to store cart lead" }, { status: 500 });
  }
}

/** Called from the confirmation page: stop the ladder. */
export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const email = String(body?.email ?? "").trim().toLowerCase();
    if (!email) return NextResponse.json({ error: "email required" }, { status: 400 });
    if (!hasDatabase()) return NextResponse.json({ ok: true }, { status: 200 });

    const result = await prisma.cartLead.updateMany({
      where: { email, recovered: false },
      data: { recovered: true },
    });
    return NextResponse.json({ recovered: result.count });
  } catch (error) {
    console.error("cart recover failed:", error);
    return NextResponse.json({ error: "Failed to recover cart" }, { status: 500 });
  }
}
