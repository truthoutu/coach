import "server-only";

import {
  MANUAL_PAYMENT_METHOD_IDS,
  paymentFlow,
  paymentMethodLabel,
  findPaymentMethod,
  type MerchantPaymentMethod,
  type PaymentFlow,
  type PaymentMethodId,
  unavailablePaymentMethods as unavailableForProvider,
  type UnavailablePaymentMethod,
  isManualMethod,
} from "./methods";

/**
 * Manual payment gateway.
 *
 * Every order — card, gift card, Bitcoin, Zelle, Chime and Cash App — is
 * confirmed by an admin. There is no hosted provider and no sandbox. The shop
 * rotates receiving details per order, so no permanent account is published on
 * the checkout page; the admin sends the current destination in the order thread.
 */

export type PaymentProviderId = "manual";
export type CardPaymentMode = "capture";

export type { MerchantPaymentMethod, PaymentFlow, PaymentMethodId, UnavailablePaymentMethod };
export { isManualMethod, MANUAL_PAYMENT_METHOD_IDS, paymentFlow, paymentMethodLabel };

export interface PaymentMethodOption {
  id: PaymentMethodId;
  label: string;
  description: string;
  flow: PaymentFlow;
}

export interface PaymentSessionInput {
  orderNumber: string;
  email: string;
  currency: string;
  lines: { name: string; description?: string; unitPrice: number; quantity: number; image?: string | null }[];
  shipping: { label: string; amount: number };
  discount: { label: string; amount: number } | null;
  total: number;
}

export type PaymentSession = { provider: "manual"; sessionId: null; url: null };
export interface PaymentSessionState {
  provider: PaymentProviderId;
  sessionId: null;
  state: "open";
  orderNumber: null;
  amountTotal: null;
  currency: null;
  email: null;
}

export function paymentProvider(): PaymentProviderId { return "manual"; }
export function cardPaymentMode(): CardPaymentMode { return "capture"; }
export function isTestMode(): false { return false; }

export function availablePaymentMethods(): PaymentMethodOption[] {
  return [
    {
      id: "card",
      label: "Credit / debit card",
      description: "Visa, Mastercard, Amex · submitted securely for manual processing",
      flow: "manual",
    },
    ...MANUAL_PAYMENT_METHOD_IDS.map((id): PaymentMethodOption => {
      const method = findPaymentMethod(id);
      return method
        ? { id, label: method.label, description: method.description, flow: "manual" }
        : { id, label: id, description: "", flow: "manual" };
    }),
  ];
}

export function unavailablePaymentMethods(): UnavailablePaymentMethod[] {
  return unavailableForProvider(paymentProvider());
}

export function isMethodAvailable(methodId: string): boolean {
  return availablePaymentMethods().some((method) => method.id === methodId);
}

export async function createPaymentSession(
  _input: PaymentSessionInput,
  _origin: string,
): Promise<PaymentSession> {
  return { provider: "manual", sessionId: null, url: null };
}

/** Manual orders have no provider session; admin confirmation is the authority. */
export async function retrievePaymentSession(_sessionId: string): Promise<PaymentSessionState> {
  return {
    provider: "manual",
    sessionId: null,
    state: "open",
    orderNumber: null,
    amountTotal: null,
    currency: null,
    email: null,
  };
}
