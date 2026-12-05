import {
  deliveryEstimate,
  getDeliveryMethod,
  type DeliveryMethod,
} from "./delivery";
import { resolveDiscount } from "./discounts";
import type { AppliedDiscount, PricedLine, QuoteResult, Totals } from "./types";

/**
 * The arithmetic of an order, in one place.
 *
 * Both the browser (for an instant, non-authoritative preview) and the API (for
 * the number that is actually charged) call `summarise`, so the two can only
 * ever disagree if the catalogue changed in between — and in that case the
 * server wins, because the payment session is created from its output.
 *
 * Everything is summed in cents: floating-point euros accumulate visible errors
 * once percentages and shipping are added on top.
 */

const toCents = (value: number): number => Math.round((Number.isFinite(value) ? value : 0) * 100);
const fromCents = (cents: number): number => Math.round(cents) / 100;

export type Summary = Pick<
  QuoteResult,
  | "deliveryMethodId"
  | "deliveryLabel"
  | "deliveryEstimate"
  | "totals"
  | "discount"
  | "discountError"
  | "itemCount"
>;

export interface SummariseOptions {
  currency?: string;
  /** Rejected-code message supplied by the caller (used when the server says no). */
  discountError?: string | null;
}

/** Sum of `unitPrice × quantity`, ignoring any discount or shipping. */
export function itemsTotalOf(lines: PricedLine[]): number {
  return fromCents(lines.reduce((sum, line) => sum + toCents(line.unitPrice) * line.quantity, 0));
}

/**
 * Turns priced lines + a delivery choice + a code into the money block shown in
 * the order summary and the billing summary.
 */
export function summarise(
  lines: PricedLine[],
  deliveryMethodId: string | null | undefined,
  discountCode: unknown,
  options: SummariseOptions = {},
): Summary {
  const currency = options.currency ?? "EUR";
  const delivery: DeliveryMethod = getDeliveryMethod(deliveryMethodId);

  const itemsCents = lines.reduce((sum, line) => sum + toCents(line.unitPrice) * line.quantity, 0);
  const shippingCents = lines.length > 0 ? toCents(delivery.price) : 0;

  const resolved = resolveDiscount(discountCode, fromCents(itemsCents));
  const discount: AppliedDiscount | null = resolved.discount;
  const discountCents = discount ? toCents(discount.amount) : 0;

  const totalCents = Math.max(0, itemsCents - discountCents + shippingCents);

  const totals: Totals = {
    itemsTotal: fromCents(itemsCents),
    shippingCost: fromCents(shippingCents),
    discountTotal: fromCents(discountCents),
    total: fromCents(totalCents),
    currency,
  };

  return {
    deliveryMethodId: delivery.id,
    deliveryLabel: delivery.label,
    deliveryEstimate: deliveryEstimate(delivery),
    totals,
    discount,
    discountError: options.discountError ?? resolved.error,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
  };
}
