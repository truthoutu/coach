import { NextResponse } from "next/server";
import { normaliseDiscountCode } from "@/lib/checkout/discounts";
import { generateOrderNumber } from "@/lib/checkout/order-number";
import {
  CheckoutError,
  parseBagLines,
  parseDeliveryMethodId,
  priceBag,
} from "@/lib/checkout/pricing";
import { saveOrder, type StoredOrder, type StoredPaymentMethod } from "@/lib/checkout/store";
import { fullName, parseAddress, validateCheckout } from "@/lib/checkout/validate";
import {
  createPaymentSession,
  isMethodAvailable,
  paymentProvider,
  cardPaymentMode,
} from "@/lib/payments";
import { manualPaymentNote } from "@/lib/payments/accounts";
import { isManualMethod, type PaymentMethodId } from "@/lib/payments/methods";
import { validateGiftCardSubmission, encryptGiftCardSecret, last4OfCode } from "@/lib/gift-cards";
import type { CardInput } from "@/lib/checkout/card";
import { cardSummary, encryptCardDetails, validateCardDetails } from "@/lib/payments/card-vault";

/**
 * Starts a hosted payment session.
 *
 * This is the only place an order is created, and it trusts nothing from the
 * request except *choices*: which products and colourways, where to deliver, how
 * fast, and which code was typed. Prices, stock, shipping and the discount are
 * resolved again here from the catalogue, so the amount sent to the provider is
 * the amount this server calculated.
 */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const ATTEMPT_TTL_MS = 2 * 60 * 1000;

/**
 * Checkout method id → database enum.
 *
 * Written out on purpose: the two vocabularies are not the same strings
 * (`gift_card` vs `GIFT_CARD`) and a blind `.toUpperCase()` breaks the moment a
 * method id contains a separator. TypeScript checks this map is exhaustive
 * against `PaymentMethodId`, so a new method cannot be added without a
 * matching database value.
 */
const PAYMENT_METHOD_BY_ID: Record<PaymentMethodId, StoredPaymentMethod> = {
  card: "CARD",
  bitcoin: "BITCOIN",
  zelle: "ZELLE",
  chime: "CHIME",
  cashapp: "CASHAPP",
  gift_card: "GIFT_CARD",
};

/**
 * What the checkout page needs to know after a successful POST: either a URL to
 * hand the shopper to (card), or "we created order X, take them to the tracker"
 * (every manual method). Keeping one shape means the browser has a single code
 * path and the double-click memo works for both flows.
 */
interface CheckoutAttempt {
  flow: "hosted" | "manual" | "card";
  /** Only set for hosted and card flows. */
  url: string | null;
  orderNumber: string;
  /** Provider session id, or null for manual methods. */
  sessionId: string | null;
  provider: "sandbox" | "stripe" | "none";
  method: PaymentMethodId;
  total: number;
  currency: string;
  expiresAt: number;
  /** Card summary for capture mode. */
  cardSummary?: { brand: string; last4: string; holder: string; expiry: string } | null;
}

function attemptResponse(attempt: CheckoutAttempt) {
  const response = NextResponse.json(
    {
      flow: attempt.flow,
      manual: attempt.flow === "manual",
      card: attempt.flow === "card",
      url: attempt.url,
      orderNumber: attempt.orderNumber,
      provider: attempt.provider,
      method: attempt.method,
      total: attempt.total,
      currency: attempt.currency,
      summary: attempt.cardSummary
        ? {
            brand: attempt.cardSummary.brand,
            last4: attempt.cardSummary.last4,
            holder: attempt.cardSummary.holder,
            expiry: attempt.cardSummary.expiry,
          }
        : null,
    },
    { headers: NO_STORE },
  );

  // The cookie lets the confirmation screen find the payment session after a
  // provider redirect. Manual orders have no session, so they keep whatever
  // cookie they already had.
  if (attempt.sessionId) {
    response.cookies.set("checkout_tracking", attempt.sessionId, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
      path: "/api/checkout", maxAge: attempt.provider === "sandbox" ? 3600 : 60 * 60 * 24 * 30,
    });
  }
  return response;
}

const globalForAttempts = globalThis as unknown as {
  __coachCheckoutAttempts?: Map<string, CheckoutAttempt>;
};

/** Short-lived memo so a double click cannot create two orders. */
function attempts(): Map<string, CheckoutAttempt> {
  if (!globalForAttempts.__coachCheckoutAttempts) {
    globalForAttempts.__coachCheckoutAttempts = new Map();
  }
  const map = globalForAttempts.__coachCheckoutAttempts;
  const now = Date.now();
  for (const [key, value] of map) {
    if (value.expiresAt <= now) map.delete(key);
  }
  return map;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400, headers: NO_STORE });
  }

  const payload = (body ?? {}) as Record<string, unknown>;
  const email = readString(payload.email) ?? "";
  const phone = readString(payload.phone);
  const billing = parseAddress(payload.billing);
  const sameAsBilling = payload.deliverySameAsBilling !== false;
  const delivery = sameAsBilling ? billing : parseAddress(payload.delivery);

  const requestedMethod = readString(payload.paymentMethod);
  if (!requestedMethod || !isMethodAvailable(requestedMethod)) {
    return NextResponse.json(
      { error: "That payment method isn't available." },
      { status: 400, headers: NO_STORE },
    );
  }
  const method = requestedMethod as PaymentMethodId;

  // Gift card validation (if gift_card method selected)
  let giftCardRecord: {
    brand: string;
    codeEncrypted: string;
    codeLast4: string;
    pinEncrypted: string | null;
    claimedValue: number | null;
  } | null = null;

  if (requestedMethod === "gift_card") {
    const giftCardInput = payload.giftCard as Record<string, unknown> | undefined;
    if (!giftCardInput) {
      return NextResponse.json(
        { error: "Gift card details are required." },
        { status: 400, headers: NO_STORE },
      );
    }
    const validation = validateGiftCardSubmission(giftCardInput);
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400, headers: NO_STORE },
      );
    }
    giftCardRecord = {
      brand: validation.brand!,
      codeEncrypted: encryptGiftCardSecret(validation.code!),
      codeLast4: last4OfCode(validation.code!),
      pinEncrypted: validation.pin ? encryptGiftCardSecret(validation.pin) : null,
      claimedValue: validation.claimedValue ?? null,
    };
  }

  const fields = validateCheckout({
    email,
    phone: phone ?? "",
    billing,
    delivery: sameAsBilling ? null : delivery,
  });
  if (Object.keys(fields).length > 0) {
    return NextResponse.json(
      { error: "Please check the highlighted fields.", fields },
      { status: 400, headers: NO_STORE },
    );
  }

  const attemptId = readString(payload.attemptId) ?? readString(request.headers.get("Idempotency-Key"));
  if (attemptId) {
    const cached = attempts().get(attemptId);
    if (cached) return attemptResponse(cached);
  }

  try {
    const lines = parseBagLines(payload.items);
    const priced = await priceBag(lines, {
      deliveryMethodId: parseDeliveryMethodId(payload.deliveryMethod),
      discountCode: normaliseDiscountCode(payload.discountCode),
    });
    return await startSession({
      request,
      attemptId,
      payload,
      priced,
      email,
      phone,
      billing,
      delivery,
      method,
      giftCardRecord,
    });
  } catch (error) {
    return checkoutFailure(error);
  }
}

/** Maps a `CheckoutError` to the right HTTP response; anything else is a 500. */
function checkoutFailure(error: unknown): NextResponse {
  if (error instanceof CheckoutError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status, headers: NO_STORE },
    );
  }
  console.error("Checkout session failed:", error);
  return NextResponse.json(
    { error: "We couldn't start payment just now. Please try again." },
    { status: 500, headers: NO_STORE },
  );
}

/**
 * Persists the priced order (PENDING_PAYMENT) and finishes the chosen method.
 *
 * Hosted (card): asks the connected provider for a session and hands the shopper
 * the redirect URL. Manual (Bitcoin, Zelle, Chime, Cash App, Gift Card): there
 * is no provider to talk to, so the order is saved with the merchant's payment
 * instructions written onto it and the shopper goes straight to the tracker,
 * where they can mark "I have paid" and stay in the thread with the team.
 *
 * Nothing here trusts the client: the amounts, delivery and discount all come
 * from `priceBag`'s catalogue lookup, so the number the provider is asked to
 * charge is always this server's number.
 */
async function startSession(input: {
  request: Request;
  attemptId: string | null;
  payload: Record<string, unknown>;
  priced: Awaited<ReturnType<typeof priceBag>>;
  email: string;
  phone: string | null;
  billing: ReturnType<typeof parseAddress>;
  delivery: ReturnType<typeof parseAddress>;
  method: PaymentMethodId;
  giftCardRecord: {
    brand: string;
    codeEncrypted: string;
    codeLast4: string;
    pinEncrypted: string | null;
    claimedValue: number | null;
  } | null;
}): Promise<NextResponse> {
  const { request, attemptId, payload, priced, email, phone, billing, delivery, method, giftCardRecord } = input;
  const origin = new URL(request.url).origin;
  const orderNumber = generateOrderNumber();
  const manual = isManualMethod(method);
  const captureCard = method === "card" && cardPaymentMode() === "capture";
  const now = new Date().toISOString();

  let summary: ReturnType<typeof cardSummary> | null = null;
  let cardCipher: string | null = null;

  if (captureCard) {
    const raw = payload.card as Record<string, unknown> | undefined;
    if (!raw) {
      return NextResponse.json(
        { error: "Card details are required.", fields: { "card.number": "Enter your card number." } },
        { status: 400, headers: NO_STORE },
      );
    }
    const card: CardInput = {
      number: typeof raw.number === "string" ? raw.number : "",
      name: typeof raw.name === "string" ? raw.name : "",
      expiry: typeof raw.expiry === "string" ? raw.expiry : "",
      cvc: typeof raw.cvc === "string" ? raw.cvc : "",
    };
    const cardErrors = validateCardDetails(card);
    if (Object.keys(cardErrors).length > 0) {
      return NextResponse.json(
        { error: "Please check the highlighted fields.", fields: cardErrors },
        { status: 400, headers: NO_STORE },
      );
    }
    summary = cardSummary(card);
    cardCipher = encryptCardDetails(card);
  }

  let paymentNote: string | null;
  if (captureCard && summary) {
    paymentNote = `Card payment authorised — ${summary.brand} ···· ${summary.last4}. Our team is confirming the charge.`;
  } else if (manual) {
    paymentNote = manualPaymentNote(method, priced.totals.total, priced.totals.currency);
  } else {
    paymentNote = "Card payment started on our secure payment page.";
  }

  const order: StoredOrder = {
    number: orderNumber,
    status: "PENDING_PAYMENT",
    currency: priced.totals.currency,
    email,
    phone,
    customerName: fullName(billing),
    billing,
    delivery,
    deliveryMethodId: priced.deliveryMethodId,
    deliveryLabel: priced.deliveryLabel,
    deliveryEstimate: priced.deliveryEstimate,
    discountCode: priced.discount?.code ?? null,
    items: priced.lines,
    itemsTotal: priced.totals.itemsTotal,
    shippingCost: priced.totals.shippingCost,
    discountTotal: priced.totals.discountTotal,
    total: priced.totals.total,
    createdAt: now,
    paymentMethod: PAYMENT_METHOD_BY_ID[method],
    paymentNote,
    customerPaidAt: captureCard ? now : null,
    card: summary,
    cardCipher,
  };

  // Persist once: if the provider call fails we still own a numbered order the
  // shopper can reference, and the attempt memo is keyed on that number.
  await saveOrder(order, giftCardRecord);

  if (captureCard) {
    const attempt: CheckoutAttempt = {
      flow: "card",
      url: null,
      orderNumber,
      sessionId: null,
      provider: "none",
      method,
      total: priced.totals.total,
      currency: priced.totals.currency,
      expiresAt: Date.now() + ATTEMPT_TTL_MS,
      cardSummary: summary,
    };
    if (attemptId) attempts().set(attemptId, attempt);
    return attemptResponse(attempt);
  }

  if (manual) {
    const attempt: CheckoutAttempt = {
      flow: "manual",
      url: null,
      orderNumber,
      sessionId: null,
      provider: paymentProvider(),
      method,
      total: priced.totals.total,
      currency: priced.totals.currency,
      expiresAt: Date.now() + ATTEMPT_TTL_MS,
    };
    if (attemptId) attempts().set(attemptId, attempt);
    return attemptResponse(attempt);
  }

  let session: Awaited<ReturnType<typeof createPaymentSession>>;
  try {
    session = await createPaymentSession(
      {
        orderNumber,
        email,
        currency: priced.totals.currency,
        lines: priced.lines.map((line) => ({
          name: line.name,
          description: line.colourway ? `Colour: ${line.colourway}` : undefined,
          unitPrice: line.unitPrice,
          quantity: line.quantity,
          image: line.image,
        })),
        shipping: { label: priced.deliveryLabel, amount: priced.totals.shippingCost },
        discount: priced.discount
          ? { label: priced.discount.label, amount: priced.discount.amount }
          : null,
        total: priced.totals.total,
      },
      origin,
    );
  } catch (error) {
    console.error("Could not create payment session", orderNumber, error);
    return NextResponse.json(
      { error: "We couldn't reach the payment provider. Please try again." },
      { status: 502, headers: NO_STORE },
    );
  }

  const attempt: CheckoutAttempt = {
    flow: "hosted",
    url: session.url,
    orderNumber,
    sessionId: session.sessionId,
    provider: session.provider,
    method,
    total: priced.totals.total,
    currency: priced.totals.currency,
    expiresAt: Date.now() + ATTEMPT_TTL_MS,
  };
  if (attemptId) attempts().set(attemptId, attempt);
  return attemptResponse(attempt);
}
