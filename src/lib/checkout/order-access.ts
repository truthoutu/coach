import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { adminPassword } from "@/lib/adminAuth";

/**
 * Proof that a browser was the one that placed an order.
 *
 * An order number is a *reference*, not a credential: it is time-derived, has
 * only 9,000 random tails, and is printed in the URL of the confirmation page.
 * `/api/checkout/verify` returned a full order — email, name, phone, both
 * addresses, items and totals — to anyone who had one. This cookie supplies
 * the missing second factor without asking the shopper to log in.
 *
 * It is issued in the checkout response, so only the browser that completed
 * checkout gets it. It is signed rather than encrypted: the order number is not
 * a secret, only the ability to mint the signature is.
 *
 * No new environment variable is required. Any existing server-side secret
 * will do; `ORDER_ACCESS_SECRET` is honoured when present, otherwise we fall
 * back through the card and admin keys. If none exist, no cookie is issued and
 * the routes fail closed rather than silently dropping the check.
 */
export const ORDER_ACCESS_COOKIE = "coach_order_access";

/** Seven days: long enough to revisit a confirmation, short enough to matter. */
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

function signingKey(): string | null {
  return (
    process.env.ORDER_ACCESS_SECRET ||
    process.env.CARD_ENC_KEY ||
    process.env.GIFT_CARD_ENC_KEY ||
    adminPassword()
  );
}

/** The signed cookie value for one order, or null if this server has no key. */
export function signOrderAccess(orderNumber: string): string | null {
  const key = signingKey();
  if (!key) return null;
  const mac = createHmac("sha256", key).update(orderNumber).digest("base64url");
  return `${orderNumber}.${mac}`;
}

/** Attach the proof to the checkout response that created the order. */
export function grantOrderAccess(response: NextResponse, orderNumber: string): void {
  const value = signOrderAccess(orderNumber);
  if (!value) return;
  response.cookies.set(ORDER_ACCESS_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

/**
 * True when this browser was granted access to this exact order.
 *
 * Constant-time comparison: the signature is a bearer value, and a timing
 * oracle would let an attacker recover it byte by byte.
 */
export function hasOrderAccess(request: NextRequest, orderNumber: string): boolean {
  const raw = request.cookies.get(ORDER_ACCESS_COOKIE)?.value;
  if (!raw) return false;
  const [granted, signature] = raw.split(".");
  if (!granted || !signature || granted !== orderNumber) return false;

  const expected = signOrderAccess(orderNumber);
  if (!expected) return false;
  const expectedSignature = expected.slice(expected.indexOf(".") + 1);

  const a = Buffer.from(signature);
  const b = Buffer.from(expectedSignature);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
