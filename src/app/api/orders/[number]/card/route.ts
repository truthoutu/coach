import { NextRequest, NextResponse } from "next/server";
import { hasDatabase, prisma } from "@/lib/prisma";
import { adminPassword } from "@/lib/adminAuth";
import { isAdminAuthorized } from "@/lib/admin-session";

export const dynamic = "force-dynamic";

/**
 * GET /api/orders/:number/card — returns the encrypted card cipher for an order.
 *
 * Used by the admin page to show "Visa ···· 4242" and offer "Reveal full card"
 * which decrypts the cipher in a separate call. The cipher never leaves the
 * server in a list view.
 *
 * ACCESS CONTROL — this route used to have none, which was a live data leak.
 *
 * `/api/orders/:number/card` is not covered by the `proxy.ts` matcher (it lists
 * `/api/orders` exactly, not `/api/orders/:path*`), so unlike every sibling
 * route in this folder it had to defend itself and did not. Anyone who guessed
 * an order number received that order's card cipher.
 *
 * Guessing is cheap: the number is `COACH-<5 base36 of Date.now()><4 digits>`,
 * and the time component is public arithmetic, not entropy. With an approximate
 * order date only 9,000 tails remain — minutes of scripted requests, with no
 * rate limiter on this path.
 *
 * Returning the cipher is not the same as returning the PAN, but it removes the
 * only layer protecting it: AES-GCM is confidentiality *plus* authentication,
 * so a leaked cipher plus a leaked key is a full card number. Defence in depth
 * means not handing out the ciphertext to strangers in the first place.
 *
 * Access now requires either the admin password (the admin page) or the email
 * address stored on the order (the customer) — the same rule `/live`,
 * `/messages` and `/gift-card` already enforce.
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

  // Admin first: the dashboard reaches this route with Basic auth, and the
  // proxy matcher does not cover it, so the check has to happen here.
  const password = adminPassword();
  const isAdmin = password !== null && isAdminAuthorized(request.headers, password);

  const claimedEmail = (request.nextUrl.searchParams.get("email") ?? "").trim().toLowerCase();

  if (!isAdmin && !claimedEmail) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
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
        email: true,
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    // Deliberately the same 404 as "no such order": distinguishing the two would
    // turn this into an order-number oracle for anyone without the email.
    if (!isAdmin && order.email.toLowerCase() !== claimedEmail) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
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