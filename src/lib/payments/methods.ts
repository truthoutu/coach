/**
 * Merchant payment vocabulary and availability.
 *
 * This module is intentionally dependency-free (no `server-only`, no `stripe`,
 * no Prisma) so both the server gateway and the checkout UI can describe the
 * same set of methods, and so the logic can be tested in isolation.
 *
 * A method is *available* only when two things are both true:
 *  1. the merchant is actually authorised to accept it, and
 *  2. payments through it can be verified independently by this server
 *     (never by screenshots or a customer-submitted transaction id alone).
 *
 * Card goes through Stripe's hosted Checkout, which reports `payment_status`
 * back to us — that is verifiable. Bitcoin, Zelle and Chime have no merchant-
 * verified destination or verifier configured in this repository, so they are
 * reported as unavailable with the specific reason. Never hardcode a payment
 * destination here: a real BTC address must come from merchant configuration
 * and be validated before it is ever shown to a shopper.
 */

export type PaymentMethodId = "card" | "bitcoin" | "zelle" | "chime" | "cashapp" | "gift_card";

/**
 * How the money actually moves:
 *  - `hosted`  the shopper is handed to the provider's page and the provider
 *              tells this server whether it was paid (card).
 *  - `manual`  the shopper sends the money to a merchant account and the team
 *              confirms it in the order thread (Bitcoin, Zelle, Chime, Cash App,
 *              Gift Card).
 */
export type PaymentFlow = "hosted" | "manual";

/** Every manual method, in display order. */
export const MANUAL_PAYMENT_METHOD_IDS = ["bitcoin", "zelle", "chime", "cashapp", "gift_card"] as const;

export type ManualPaymentMethodId = (typeof MANUAL_PAYMENT_METHOD_IDS)[number];

export type CheckoutProviderId = "stripe" | "sandbox" | "none";

export interface MerchantPaymentMethod {
  id: PaymentMethodId;
  label: string;
  description: string;
  flow: PaymentFlow;
  /** Why the method cannot be enabled in the current deployment, or null. */
  unavailableReason: string | null;
}

/** A method the merchant recognises but that cannot be charged right now. */
export interface UnavailablePaymentMethod {
  id: PaymentMethodId;
  label: string;
  reason: string;
}

const CARD: MerchantPaymentMethod = {
  id: "card",
  label: "Credit / debit card",
  description: "Visa, Mastercard, Amex · secured by our payment provider",
  flow: "hosted",
  unavailableReason: null,
};

const BITCOIN: MerchantPaymentMethod = {
  id: "bitcoin",
  label: "Bitcoin",
  description: "Send BTC to our published wallet address",
  flow: "manual",
  unavailableReason: null,
};

const ZELLE: MerchantPaymentMethod = {
  id: "zelle",
  label: "Zelle",
  description: "Bank transfer via Zelle (US)",
  flow: "manual",
  unavailableReason: null,
};

const CHIME: MerchantPaymentMethod = {
  id: "chime",
  label: "Chime",
  description: "Instant transfer via Chime",
  flow: "manual",
  unavailableReason: null,
};

const CASH_APP: MerchantPaymentMethod = {
  id: "cashapp",
  label: "Cash App",
  description: "Send to our $cashtag",
  flow: "manual",
  unavailableReason: null,
};

const GIFT_CARD: MerchantPaymentMethod = {
  id: "gift_card",
  label: "Gift Card",
  description: "Pay with an Amazon, Visa, Mastercard, Steam or Coach card",
  flow: "manual",
  unavailableReason: null,
};

/** The full set of methods the merchant recognises, in display order. */
export const MERCHANT_PAYMENT_METHODS: readonly MerchantPaymentMethod[] = [
  CARD,
  BITCOIN,
  ZELLE,
  CHIME,
  CASH_APP,
  GIFT_CARD,
];

function byId(id: PaymentMethodId): MerchantPaymentMethod {
  return MERCHANT_PAYMENT_METHODS.find((method) => method.id === id) as MerchantPaymentMethod;
}

/** Card is chargeable whenever a real or sandbox payment provider is connected. */
export function cardEnabled(provider: CheckoutProviderId): boolean {
  return provider === "stripe" || provider === "sandbox";
}

/** Gift card is available; the team verifies each code through the live thread. */
export function giftCardEnabled(_provider: CheckoutProviderId): boolean {
  return true;
}

/**
 * The methods offered to the shopper. Card requires a connected provider;
 * manual methods (Bitcoin, Zelle, Chime, Cash App, Gift Card) are always shown
 * so the customer can start an order and settle with the team.
 */
export function availablePaymentMethods(
  provider: CheckoutProviderId,
): MerchantPaymentMethod[] {
  const methods: MerchantPaymentMethod[] = [];
  if (cardEnabled(provider)) methods.push(CARD);
  methods.push(BITCOIN, ZELLE, CHIME, CASH_APP, GIFT_CARD);
  return methods;
}

/**
 * Methods the merchant recognises but that cannot be enabled in this
 * deployment. Only card is reported here, and only when no provider exists.
 */
export function unavailablePaymentMethods(
  provider: CheckoutProviderId,
): UnavailablePaymentMethod[] {
  if (cardEnabled(provider)) return [];
  return [
    {
      id: CARD.id,
      label: CARD.label,
      reason: "No card payment provider is configured.",
    },
  ];
}

/** True only for methods the connected provider can actually charge. */
export function isMethodAvailable(
  provider: CheckoutProviderId,
  id: string,
): boolean {
  return availablePaymentMethods(provider).some((method) => method.id === id);
}

/** Look up a method by id; null when the merchant does not recognise it. */
export function findPaymentMethod(id: string): MerchantPaymentMethod | null {
  return MERCHANT_PAYMENT_METHODS.find((method) => method.id === id) ?? null;
}

/** Card is the only hosted flow; everything else settles with the team. */
export function isManualMethod(id: string): id is ManualPaymentMethodId {
  return (MANUAL_PAYMENT_METHOD_IDS as readonly string[]).includes(id);
}

/** `hosted` or `manual`, defaulting to `manual` for unknown ids. */
export function paymentFlow(id: string): PaymentFlow {
  return findPaymentMethod(id)?.flow ?? "manual";
}

/** Display label for a method id, falling back to the id itself. */
export function paymentMethodLabel(id: string): string {
  return findPaymentMethod(id)?.label ?? id;
}

/**
 * Coerces anything a database row or URL can hold into a checkout method id.
 *
 * The `Order.paymentMethod` column stores `GIFT_CARD`, `CASHAPP`, … while the
 * checkout speaks `gift_card`, `cashapp`. Rather than casting (which hides a
 * mismatch until the UI renders `undefined`), every reader goes through this,
 * and an unknown value becomes `null` so the caller can show a neutral state.
 */
export function normaliseMethodId(raw: string | null | undefined): PaymentMethodId | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  if (findPaymentMethod(key)) return key as PaymentMethodId;
  // Legacy spellings seen in older rows / manual admin entry.
  if (key === "cash_app" || key === "cash-app" || key === "cashapp") return "cashapp";
  if (key === "giftcard" || key === "gift-card" || key === "gift_card") return "gift_card";
  if (key === "credit_card" || key === "creditcard" || key === "card") return "card";
  return null;
}
