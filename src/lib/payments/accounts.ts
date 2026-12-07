/**
 * Merchant settlement accounts for the manual payment methods.
 *
 * Receiving destinations are NOT configured here. The store rotates payment
 * details for every order, so no permanent Bitcoin address, Zelle recipient,
 * Chime handle or $cashtag is ever published. After checkout, the admin posts
 * the current destination in the order thread where the customer can see it.
 *
 * This module has no `server-only` import so the same labels can be rendered on
 * the client from the checkout config payload.
 */

import { formatPrice } from "@/lib/money";
import {
  findPaymentMethod,
  MANUAL_PAYMENT_METHOD_IDS,
  type ManualPaymentMethodId,
} from "./methods";

/** One "pay to this" line: a label plus a value the shopper can copy. */
export interface ManualPaymentField {
  label: string;
  value: string;
}

export interface ManualPaymentDetails {
  method: ManualPaymentMethodId;
  label: string;
  description: string;
  /** Where to send the money. Empty when the merchant has not published it. */
  fields: ManualPaymentField[];
  /** Ordered, one sentence each. Rendered as a numbered list. */
  steps: string[];
  /** Extra warning/notice, or null. */
  note: string | null;
  /** True when every destination this method needs is configured. */
  ready: boolean;
}

/**
 * The store rotates receiving details per order. No destination is ever read
 * from environment or published on checkout — the admin sends the current
 * Bitcoin wallet, Zelle recipient, Chime recipient or $cashtag in the order
 * thread after the order is placed.
 */
function destination(_method: Exclude<ManualPaymentMethodId, "gift_card">): null {
  return null;
}

const METHOD_STEPS: Record<ManualPaymentMethodId, string[]> = {
  bitcoin: [
    "Place your order to receive your order number and live order page.",
    "Our team will post the current Bitcoin wallet address in that order page.",
    "Send exactly the order total in BTC to the address we send. Network fees are paid separately by you.",
    "Tap “I have paid” with the transaction ID, and we will confirm once our team verifies the transfer.",
  ],
  zelle: [
    "Place your order to receive your order number and live order page.",
    "Our team will post a fresh Zelle recipient for this order in that order page.",
    "Send exactly the order total from your bank's Zelle screen to that recipient.",
    "Tap “I have paid” with the name on the sending account, and we will confirm once the transfer is matched.",
  ],
  chime: [
    "Place your order to receive your order number and live order page.",
    "Our team will post the current Chime recipient for this order in that order page.",
    "Send exactly the order total in Chime to that recipient.",
    "Tap “I have paid” with the payment reference, and we will confirm once the transfer is matched.",
  ],
  cashapp: [
    "Place your order to receive your order number and live order page.",
    "Our team will post the current $cashtag for this order in that order page.",
    "Send exactly the order total to that $cashtag, with your order number in the note.",
    "Tap “I have paid” with the payment note, and we will confirm once the transfer is matched.",
  ],
  gift_card: [
    "Enter the brand, the code and — if the card has one — its PIN below.",
    "Place the order: the code is encrypted the moment it reaches our server.",
    "Our team redeems and verifies the card; your order page updates when it clears.",
    "If a card is rejected you can submit another code from the same order page.",
  ],
};

const NOTES: Record<ManualPaymentMethodId, string | null> = {
  bitcoin: "Send Bitcoin (BTC) on the Bitcoin network only. The total is fixed when you place the order; network fees are separate.",
  zelle: "Zelle works inside the United States only. The name on the sending account must match the billing name.",
  chime: "Chime transfers are instant, but can take a few minutes to appear on our side.",
  cashapp: "Add your order number as the payment note so we can match the transfer instantly.",
  gift_card: "We accept Amazon, Visa/Mastercard prepaid, Steam, Apple, Google Play and Coach cards. We never ask for your PIN anywhere else.",
};

/**
 * The destination block for one manual method. `ready` is false when the
 * merchant has not configured the account yet (or configured it implausibly).
 */
export function manualPaymentDetails(method: ManualPaymentMethodId): ManualPaymentDetails {
  const merchant = findPaymentMethod(method);
  const field = method === "gift_card" ? null : destination(method);

  return {
    method,
    label: merchant?.label ?? method,
    description: merchant?.description ?? "",
    fields: field ? [field] : [],
    steps: METHOD_STEPS[method],
    note: NOTES[method] ?? null,
    ready: method === "gift_card" ? true : Boolean(field),
  };
}

/** Every manual method, in the order the checkout tiles show them. */
export function manualPaymentMethods(): ManualPaymentDetails[] {
  return MANUAL_PAYMENT_METHOD_IDS.map(manualPaymentDetails);
}

/**
 * The welcome note stored on the order (`Order.paymentNote`) the moment it is
 * created. It deliberately contains no destination: the store rotates details,
 * and the admin posts the current ones in the order thread.
 */
export function manualPaymentNote(
  method: ManualPaymentMethodId,
  amount: number,
  currency: string,
): string | null {
  if (method === "gift_card") {
    return "Gift card submitted at checkout — our team verifies the code before the order ships.";
  }

  const details = manualPaymentDetails(method);
  const amountText = formatPrice(amount, currency);
  return `${details.label}: send exactly ${amountText}. Our team is preparing your order-specific payment details and will post them here shortly.`;
}

/** Kept for diagnostics; destinations are now admin-posted, not env-based. */
export function destinationEnvKey(method: ManualPaymentMethodId): string | null {
  return method === "gift_card" ? null : `ADMIN:${method.toUpperCase()}`;
}

