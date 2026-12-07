/**
 * Merchant payment vocabulary and availability.
 *
 * This module is intentionally dependency-free (no `server-only`, no `stripe`,
 * no Prisma) so both the server gateway and the checkout UI can describe the
 * same set of methods, and so the logic can be tested in isolation.
 *
 * A method is available when the merchant accepts it. Every method is manual:
 * the customer submits the required details or chooses the method, and an admin
 * verifies and confirms the payment. No hosted provider or automatic verifier
 * is involved. Receiving destinations rotate per order and are posted by admin.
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

export type CheckoutProviderId = "manual";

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
  description: "Visa, Mastercard, Amex · submitted securely for manual processing",
  flow: "manual",
  unavailableReason: null,
};

const BITCOIN: MerchantPaymentMethod = {
  id: "bitcoin",
  label: "Bitcoin",
  description: "Send BTC — our team will provide the current wallet address",
  flow: "manual",
  unavailableReason: null,
};

const ZELLE: MerchantPaymentMethod = {
  id: "zelle",
  label: "Zelle",
  description: "Bank transfer via Zelle — fresh recipient provided per order",
  flow: "manual",
  unavailableReason: null,
};

const CHIME: MerchantPaymentMethod = {
  id: "chime",
  label: "Chime",
  description: "Instant transfer — fresh recipient provided per order",
  flow: "manual",
  unavailableReason: null,
};

const CASH_APP: MerchantPaymentMethod = {
  id: "cashapp",
  label: "Cash App",
  description: "Send to the current $cashtag provided for your order",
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



/**
 * Every method is manual. Card details, gift cards and transfers are captured
 * or described at checkout, then an admin verifies and confirms the order.
 */
export function cardEnabled(_provider: CheckoutProviderId): boolean {
  return true;
}

/** Gift card is available; the team verifies each code through the live thread. */
export function giftCardEnabled(_provider: CheckoutProviderId): boolean {
  return true;
}

/**
 * Every method is available. No permanent receiving account is exposed here:
 * the admin sends the current destination in the order thread after checkout.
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
 * deployment. Card is now always available (hosted or on-site capture), so
 * nothing is reported here — kept for the shape of the checkout config.
 */
export function unavailablePaymentMethods(
  _provider: CheckoutProviderId,
): UnavailablePaymentMethod[] {
  return [];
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

/** Card, gift cards and every transfer method all settle with the team. */
export function isManualMethod(_id: string): true {
  return true;
}

/** Everything is manual. */
export function paymentFlow(_id: string): PaymentFlow {
  return "manual";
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
