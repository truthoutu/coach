/**
 * Merchant settlement accounts for the manual payment methods.
 *
 * Manual methods (Bitcoin, Zelle, Chime, Cash App) only work if the shopper is
 * told *exactly* where to send the money. Those destinations belong to the
 * merchant, so they are configuration, never hardcoded in a component:
 *
 *   PAYMENT_BITCOIN_ADDRESS   bc1… / 1… / 3… address
 *   PAYMENT_ZELLE_HANDLE      email or US phone registered with Zelle
 *   PAYMENT_CHIME_HANDLE      $ChimeSign or the phone/email on the account
 *   PAYMENT_CASHAPP_CASHTAG   $cashtag
 *
 * Anything left blank is treated as "not published yet": the method still works
 * (the order is created and the thread opens) but the panel and the order note
 * say the team will send the account. That is exactly how the shop is run today,
 * except now it is explicit, validated, and written down once.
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

const ENV_KEYS: Record<Exclude<ManualPaymentMethodId, "gift_card">, string> = {
  bitcoin: "PAYMENT_BITCOIN_ADDRESS",
  zelle: "PAYMENT_ZELLE_HANDLE",
  chime: "PAYMENT_CHIME_HANDLE",
  cashapp: "PAYMENT_CASHAPP_CASHTAG",
};

/** Trimmed env value, or "" when unset. */
function setting(name: string): string {
  return (process.env[name] ?? "").trim();
}

/** Loose structural check — a typo in an address is worse than no address. */
function looksLikeBitcoinAddress(value: string): boolean {
  return /^(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/i.test(value);
}

function destination(
  method: Exclude<ManualPaymentMethodId, "gift_card">,
): ManualPaymentField | null {
  const raw = setting(ENV_KEYS[method]);
  if (!raw) return null;

  switch (method) {
    case "bitcoin":
      return looksLikeBitcoinAddress(raw) ? { label: "Bitcoin address", value: raw } : null;
    case "zelle":
      return { label: "Zelle recipient", value: raw };
    case "chime":
      return { label: "Chime recipient", value: raw.startsWith("$") ? raw : `$${raw}` };
    case "cashapp":
      return { label: "Cash App $cashtag", value: raw.startsWith("$") ? raw : `$${raw}` };
    default:
      return null;
  }
}

const METHOD_STEPS: Record<ManualPaymentMethodId, string[]> = {
  bitcoin: [
    "Place the order to get your order number and live order page.",
    "Send exactly the order total in BTC to the address above — network fees are on top of it.",
    "Tap “I have paid” on your order page so our team knows to check the wallet.",
    "We confirm the transfer on-chain and move your order into processing.",
  ],
  zelle: [
    "Place the order to get your order number and live order page.",
    "Send the exact amount from your bank's Zelle screen to the recipient above.",
    "Tap “I have paid” on your order page with the name on the sending account.",
    "We match the transfer to your order and move it into processing.",
  ],
  chime: [
    "Place the order to get your order number and live order page.",
    "Send the exact amount in Chime to the recipient above.",
    "Tap “I have paid” on your order page so our team knows to check the account.",
    "We confirm the transfer and move your order into processing.",
  ],
  cashapp: [
    "Place the order to get your order number and live order page.",
    "Send the exact amount to the $cashtag above, with your order number in the note.",
    "Tap “I have paid” on your order page so our team knows to check the account.",
    "We confirm the transfer and move your order into processing.",
  ],
  gift_card: [
    "Enter the brand, the code and — if the card has one — its PIN below.",
    "Place the order: the code is encrypted the moment it reaches our server.",
    "Our team redeems and verifies the card; your order page updates when it clears.",
    "If a card is rejected you can submit another code from the same order page.",
  ],
};

const NOTES: Record<ManualPaymentMethodId, string | null> = {
  bitcoin: "Only send Bitcoin (BTC) on the Bitcoin network. The EUR total is fixed the moment you place the order.",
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
 * The note stored on the order (`Order.paymentNote`) the moment it is created,
 * so the customer's order page can show the destination without waiting for an
 * admin to type it, and so support sees exactly what the shopper was told.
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
  if (details.fields.length === 0) {
    return `${details.label}: send exactly ${amountText}. Our team will post the receiving account in this order thread.`;
  }

  const lines = [`${details.label}: send exactly ${amountText} to`];
  for (const field of details.fields) lines.push(`${field.label}: ${field.value}`);
  lines.push("Tap “I have paid” on your order page once the transfer is sent.");
  return lines.join("\n");
}

/** Exposed for diagnostics: the env var each method reads. */
export function destinationEnvKey(method: ManualPaymentMethodId): string | null {
  return method === "gift_card" ? null : ENV_KEYS[method];
}

