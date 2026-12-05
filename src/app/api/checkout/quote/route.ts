import { NextResponse } from "next/server";
import { normaliseDiscountCode } from "@/lib/checkout/discounts";
import {
  CheckoutError,
  parseBagLines,
  parseDeliveryMethodId,
  priceBag,
} from "@/lib/checkout/pricing";

/**
 * Server-side quote for the bag, the chosen delivery service and any code.
 *
 * The checkout screen calls this whenever either input changes, which is what
 * makes switching delivery re-price the order: the browser never adds up money
 * on its own for the number that gets charged.
 */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400, headers: NO_STORE });
  }

  const payload = (body ?? {}) as {
    items?: unknown;
    deliveryMethod?: unknown;
    discountCode?: unknown;
  };

  try {
    const lines = parseBagLines(payload.items);
    const quote = await priceBag(lines, {
      deliveryMethodId: parseDeliveryMethodId(payload.deliveryMethod),
      discountCode: normaliseDiscountCode(payload.discountCode),
    });
    return NextResponse.json({ quote }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: NO_STORE },
      );
    }
    console.error("Checkout quote failed:", error);
    return NextResponse.json(
      { error: "We couldn’t price your bag just now. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
