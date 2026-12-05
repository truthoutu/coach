import { formatPrice } from "@/lib/money";
import type { AppliedDiscount } from "./types";

/**
 * Promotional codes.
 *
 * The same table is used to preview a discount in the browser and to charge it
 * on the server — but only the server decides: `/api/checkout/session` re-runs
 * `resolveDiscount` against catalogue prices before a payment session exists, so
 * a tampered request cannot buy a discount it is not entitled to.
 */
export interface DiscountRule {
  code: string;
  label: string;
  /** Percentage of the items total. */
  percent?: number;
  /** Flat amount in store currency. */
  amountOff?: number;
  /** Minimum items total required before the code applies. */
  minItemsTotal?: number;
}

export const DISCOUNT_CODES: Record<string, DiscountRule> = {
  COACH10: { code: "COACH10", label: "10% off", percent: 10 },
  ATELIER50: {
    code: "ATELIER50",
    label: "€50 off orders over €400",
    amountOff: 50,
    minItemsTotal: 400,
  },
};

const MAX_CODE_LENGTH = 32;

/** Uppercased, trimmed, and bounded — `null` when nothing usable was supplied. */
export function normaliseDiscountCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.trim().toUpperCase();
  if (code.length === 0 || code.length > MAX_CODE_LENGTH) return null;
  return code;
}

export function discountForCode(code: string | null, itemsTotal: number): AppliedDiscount | null {
  return resolveDiscount(code, itemsTotal).discount;
}

/**
 * Validates a code against an items total and returns the money it removes.
 * Amounts are computed in cents so repeated percentage maths cannot drift.
 */
export function resolveDiscount(
  input: unknown,
  itemsTotal: number,
): { discount: AppliedDiscount | null; error: string | null } {
  const code = normaliseDiscountCode(input);
  if (!code) return { discount: null, error: null };

  const rule = DISCOUNT_CODES[code];
  if (!rule) return { discount: null, error: "That code isn’t valid." };

  const itemsCents = Math.max(0, Math.round(itemsTotal * 100));
  if (typeof rule.minItemsTotal === "number" && itemsTotal < rule.minItemsTotal) {
    return {
      discount: null,
      error: `${rule.code} applies to orders over ${formatPrice(rule.minItemsTotal)}.`,
    };
  }

  let offCents = 0;
  if (typeof rule.percent === "number") offCents += Math.round((itemsCents * rule.percent) / 100);
  if (typeof rule.amountOff === "number") offCents += Math.round(rule.amountOff * 100);
  offCents = Math.min(offCents, itemsCents);

  if (offCents <= 0) return { discount: null, error: "That code isn’t valid." };

  return {
    discount: { code: rule.code, label: rule.label, amount: offCents / 100 },
    error: null,
  };
}
