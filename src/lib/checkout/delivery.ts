/**
 * Delivery options, shared by the checkout screens and the server-side pricer.
 *
 * The browser needs labels and prices to render the choice instantly; the server
 * re-reads this same table when it creates the payment session, so the amount on
 * screen is the amount the provider is asked to charge. Nothing here imports the
 * catalogue or Prisma — that is what keeps it safe inside a client component.
 */
export type DeliveryMethodId = "standard" | "express";

export interface DeliveryMethod {
  id: DeliveryMethodId;
  label: string;
  description: string;
  /** Working days, inclusive: `minDays`–`maxDays`. */
  minDays: number;
  maxDays: number;
  /** Shipping charge in EUR. */
  price: number;
}

export const DELIVERY_METHODS: readonly DeliveryMethod[] = [
  {
    id: "standard",
    label: "Standard delivery",
    description: "Tracked and insured, signature on delivery",
    minDays: 3,
    maxDays: 5,
    price: 9.9,
  },
  {
    id: "express",
    label: "Express delivery",
    description: "Priority courier, delivered before noon",
    minDays: 1,
    maxDays: 2,
    price: 19.9,
  },
];

export const DEFAULT_DELIVERY_METHOD: DeliveryMethodId = "standard";

/** Never throws: an unknown id (stale draft, tampered request) falls back to default. */
export function getDeliveryMethod(id: string | null | undefined): DeliveryMethod {
  return DELIVERY_METHODS.find((method) => method.id === id) ?? DELIVERY_METHODS[0];
}

/** "3–5 business days" — the estimate shown next to each option. */
export function deliveryEstimate(method: DeliveryMethod): string {
  if (method.minDays === method.maxDays) return `${method.minDays} business day`;
  return `${method.minDays}–${method.maxDays} business days`;
}
