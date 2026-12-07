/**
 * Checkout vocabulary, shared by client components, API routes and the
 * server-side pricer. Kept free of runtime imports (types only) so both sides
 * of the wire can describe the same shapes.
 */

import type { DeliveryMethod, DeliveryMethodId } from "./delivery";
import type { ManualPaymentDetails } from "@/lib/payments/accounts";

/** Which payment backend the deployment is wired to. */
export type CheckoutProvider = "stripe" | "sandbox" | "none";

/** All payment methods the merchant recognises — only some are enabled. */
export type PaymentMethodId = "card" | "bitcoin" | "zelle" | "chime" | "cashapp" | "gift_card";

/** How the money moves for a method: through the provider, or via the team. */
export type PaymentFlow = "hosted" | "manual";

export interface CheckoutMethodOption {
  id: PaymentMethodId;
  label: string;
  description: string;
  flow: PaymentFlow;
}

/** A method the merchant recognises but that cannot be charged in this deployment. */
export interface UnavailablePaymentMethod {
  id: PaymentMethodId;
  label: string;
  reason: string;
}

/** What `/api/checkout/config` tells the checkout screen it may render. */
export interface CheckoutConfig {
  /** Kept for the checkout footer link; manual orders are tracked by order number. */
  hasTrackedOrder: boolean;
  /**
   * Manual payment only. Card details, gift cards and every transfer method are
   * reviewed and confirmed by our team; no provider or sandbox is involved.
   */
  provider: "manual";
  /** Always false: live payments are real and confirmed by a human. */
  testMode: false;
  methods: CheckoutMethodOption[];
  unavailableMethods: UnavailablePaymentMethod[];
  /**
   * Method labels/steps only. Receiving details are deliberately not published
   * here: the store rotates them per order and the admin sends them in the thread.
   */
  manualPayments: ManualPaymentDetails[];
  deliveryMethods: DeliveryMethod[];
  defaultDeliveryMethod: DeliveryMethodId;
  currency: string;
  cardMode: "capture";
}

/** A postal address exactly as it is typed into the checkout forms. */
export interface Address {
  firstName: string;
  lastName: string;
  address: string;
  address2?: string;
  city: string;
  postalCode: string;
  country: string;
}

/**
 * One bag line after the server has resolved it against the catalogue.
 * `unitPrice` is the authoritative price — the browser's stored bag is only a
 * hint, never a source of truth.
 */
export interface PricedLine {
  /** Stable line id (product id, or `id::colourway` for extra colourways). */
  id: string;
  productId: string;
  name: string;
  colourway: string | null;
  sku: string | null;
  image: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

/** A discount that has actually been applied, with the amount it removed. */
export interface AppliedDiscount {
  code: string;
  label: string;
  /** Money taken off the items total, in store currency. */
  amount: number;
}

/** Order amounts. Every field is in store currency (EUR), 2 decimals. */
export interface Totals {
  itemsTotal: number;
  shippingCost: number;
  discountTotal: number;
  total: number;
  currency: string;
}

/** A line whose quantity was reduced (or dropped) because stock ran down. */
export interface QuantityAdjustment {
  lineId: string;
  name: string;
  requested: number;
  applied: number;
  reason: "stock" | "sold-out";
}

/** The full priced view of the bag, as returned by `/api/checkout/quote`. */
export interface QuoteResult {
  lines: PricedLine[];
  deliveryMethodId: string;
  /** Rendering copy for the chosen service ("Standard delivery", "3–5 business days"). */
  deliveryLabel: string;
  deliveryEstimate: string;
  totals: Totals;
  discount: AppliedDiscount | null;
  /** Set when a submitted code was rejected, so the form can explain why. */
  discountError: string | null;
  itemCount: number;
  adjustments: QuantityAdjustment[];
}
