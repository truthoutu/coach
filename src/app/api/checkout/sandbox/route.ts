import { NextResponse } from "next/server";
import { authoriseSandboxSession, sandboxEnabled } from "@/lib/payments/sandbox";

/**
 * Records the shopper's decision inside the local payment sandbox.
 *
 * This route only exists in development (or when `ALLOW_PAYMENT_SANDBOX=1` is
 * explicitly set) and is never reached by a real charge: the sandbox itself
 * refuses to serve sessions once a Stripe key exists. It mirrors, in miniature,
 * what the provider's hosted page would do — it stores no card data and only
 * flips a status that `/api/checkout/verify` then reads back.
 */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST(request: Request) {
  if (!sandboxEnabled()) {
    return NextResponse.json(
      { error: "The payment sandbox is not available." },
      { status: 404, headers: NO_STORE },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400, headers: NO_STORE });
  }

  const payload = (body ?? {}) as { sessionId?: unknown; outcome?: unknown };
  const sessionId = typeof payload.sessionId === "string" ? payload.sessionId.trim() : "";
  const outcome = payload.outcome === "paid" ? "paid" : payload.outcome === "declined" ? "declined" : null;

  if (!sessionId || !outcome) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400, headers: NO_STORE });
  }

  const session = authoriseSandboxSession(sessionId, outcome);
  if (!session) {
    return NextResponse.json({ error: "That payment session has expired." }, { status: 404, headers: NO_STORE });
  }

  return NextResponse.json({ status: session.status, sessionId: session.id }, { headers: NO_STORE });
}
