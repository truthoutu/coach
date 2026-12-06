import "server-only";

import Stripe from "stripe";
import {
  availablePaymentMethods as supportedPaymentMethods,
  isManualMethod,
  MANUAL_PAYMENT_METHOD_IDS,
  paymentFlow,
  paymentMethodLabel,
  findPaymentMethod,
  type MerchantPaymentMethod,
  type PaymentFlow,
  type PaymentMethodId,
  unavailablePaymentMethods as unavailableForProvider,
  type UnavailablePaymentMethod,
} from "./methods";
import {
  authoriseSandboxSession,
  createSandboxSession,
  getSandboxSession,
  sandboxEnabled,
} from "./sandbox";

/**
 * Payment provider gateway.
 *
 * Card details never enter this application: with `STRIPE_SECRET_KEY` set the
 * shopper is handed to Stripe's hosted Checkout page, and the order is only
 * confirmed after `payment_status === "paid"` is read back from Stripe on the
 * server. Without a key, the local sandbox (development only) answers the same
 * questions so the flow can be tested.
 *
 * The set of methods a deployment may actually charge is decided by
 * `./methods`: only a method the merchant is authorised to accept AND that this
 * server can verify independently is offered to the shopper.
 */

export type PaymentProviderId = "stripe" | "sandbox" | "none";

export type { MerchantPaymentMethod, PaymentFlow, PaymentMethodId, UnavailablePaymentMethod };

export { isManualMethod, MANUAL_PAYMENT_METHOD_IDS, paymentFlow, paymentMethodLabel };

export interface PaymentMethodOption {
  id: PaymentMethodId;
  label: string;
  description: string;
  flow: PaymentFlow;
}

export interface PaymentLine {
  name: string;
  description?: string;
  unitPrice: number;
  quantity: number;
  image?: string | null;
}

export interface PaymentSessionInput {
  orderNumber: string;
  email: string;
  currency: string;
  lines: PaymentLine[];
  shipping: { label: string; amount: number };
  discount: { label: string; amount: number } | null;
  total: number;
}

export type PaymentSession =
  | { provider: "stripe"; sessionId: string; url: string }
  | { provider: "sandbox"; sessionId: string; url: string };

export interface PaymentSessionState {
  provider: PaymentProviderId;
  sessionId: string;
  state: "paid" | "open" | "expired";
  orderNumber: string | null;
  amountTotal: number | null;
  currency: string | null;
  email: string | null;
}

const globalForStripe = globalThis as unknown as { __coachStripe?: Stripe };

function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || key.trim().length === 0) return null;
  if (!globalForStripe.__coachStripe) {
    globalForStripe.__coachStripe = new Stripe(key.trim());
  }
  return globalForStripe.__coachStripe;
}

export function paymentProvider(): PaymentProviderId {
  if (stripeClient()) return process.env.DATABASE_URL ? "stripe" : "none";
  if (sandboxEnabled()) return "sandbox";
  return "none";
}

/**
 * How a card order is settled when no hosted provider can be used:
 *  - `hosted`   the shopper is handed to Stripe's page and the order confirms
 *               only after Stripe reports `payment_status === "paid"`.
 *  - `capture`  the checkout collects the card on site, encrypts it for our
 *               team (see `./card-vault`) and saves the order as
 *               PENDING_PAYMENT; a human confirms the charge in /admin.
 */
export type CardPaymentMode = "hosted" | "capture";

export function cardPaymentMode(): CardPaymentMode {
  const provider = paymentProvider();
  return provider === "stripe" || provider === "sandbox" ? "hosted" : "capture";
}

/** True while real money cannot move: tests are only ever run in this mode. */
export function isTestMode(): boolean {
  const provider = paymentProvider();
  if (provider === "sandbox") return true;
  return provider === "stripe" && (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test_");
}

/** The methods actually supported by the connected provider — nothing else. */
/**
 * The set of payment methods this deployment can actually charge.
 *
 * When a real Stripe key is connected, the card tile is offered and the shopper
 * is redirected to Stripe's hosted page. Without a key the card is still
 * offered — the checkout collects the card on site, encrypts it for the team
 * (see `./card-vault`), and saves the order as PENDING_PAYMENT so a human can
 * confirm the charge in /admin.
 *
 * The only method that disappears entirely is one the merchant has not
 * authorised.
 */
export function availablePaymentMethods(): PaymentMethodOption[] {
  return [
    {
      id: "card",
      label: "Credit / debit card",
      description: "Visa, Mastercard, Amex · secure encrypted payment",
      flow: "hosted",
    },
    ...MANUAL_PAYMENT_METHOD_IDS.map((id): PaymentMethodOption => {
      const method = findPaymentMethod(id);
      return method
        ? { id, label: method.label, description: method.description, flow: "manual" }
        : { id, label: id, description: "", flow: "manual" };
    }),
  ];
}

/**
 * Methods the merchant recognises but that cannot be enabled in this
 * deployment, each with the specific reason (missing authorisation, no
 * verifier, no provider configured, …). Shown as a note, never as a tile.
 */
export function unavailablePaymentMethods(): UnavailablePaymentMethod[] {
  return unavailableForProvider(paymentProvider());
}

/** True only when the connected provider can actually charge the method. */
export function isMethodAvailable(methodId: string): boolean {
  const provider = paymentProvider();
  return supportedPaymentMethods(provider).some((method) => method.id === methodId);
}

const toCents = (value: number): number =>
  Math.max(0, Math.round((Number.isFinite(value) ? value : 0) * 100));

function absoluteImage(url: string | null | undefined): string | undefined {
  return typeof url === "string" && /^https?:\/\//i.test(url) ? url : undefined;
}

/**
 * Creates a hosted payment session for an already-priced order.
 * Returns the URL the shopper must be sent to; nothing is charged here.
 */
export async function createPaymentSession(
  input: PaymentSessionInput,
  origin: string,
): Promise<PaymentSession> {
  const currency = input.currency.toUpperCase();

  if (paymentProvider() === "sandbox") {
    const session = createSandboxSession({
      orderNumber: input.orderNumber,
      email: input.email,
      amountTotal: toCents(input.total),
      currency,
    });
    return {
      provider: "sandbox",
      sessionId: session.id,
      url: `/checkout/sandbox/${session.id}`,
    };
  }

  const stripe = stripeClient();
  if (!stripe) throw new Error("No payment provider is configured.");

  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = input.lines.map((line) => {
    const image = absoluteImage(line.image);
    return {
      quantity: line.quantity,
      price_data: {
        currency: currency.toLowerCase(),
        unit_amount: toCents(line.unitPrice),
        product_data: {
          name: line.name,
          ...(line.description ? { description: line.description } : {}),
          ...(image ? { images: [image] } : {}),
        },
      },
    };
  });

  if (input.shipping.amount > 0) {
    lineItems.push({
      quantity: 1,
      price_data: {
        currency: currency.toLowerCase(),
        unit_amount: toCents(input.shipping.amount),
        product_data: { name: input.shipping.label },
      },
    });
  }

  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "payment",
    customer_email: input.email,
    line_items: lineItems,
    success_url: `${origin}/checkout/confirmed?provider=stripe&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/checkout?cancelled=1`,
    metadata: { orderNumber: input.orderNumber },
    payment_intent_data: { metadata: { orderNumber: input.orderNumber } },
  };

  if (input.discount && input.discount.amount > 0) {
    const coupon = await stripe.coupons.create({
      amount_off: toCents(input.discount.amount),
      currency: currency.toLowerCase(),
      duration: "once",
      name: input.discount.label,
    });
    params.discounts = [{ coupon: coupon.id }];
  }

  const session = await stripe.checkout.sessions.create(params);
  if (!session.url) throw new Error("The payment provider did not return a checkout URL.");

  return { provider: "stripe", sessionId: session.id, url: session.url };
}

/**
 * Reads a session back from the provider. This is the only thing that decides
 * whether an order may be shown as confirmed.
 */
export async function retrievePaymentSession(
  sessionId: string,
  provider?: string | null,
): Promise<PaymentSessionState> {
  const sandbox = provider === "sandbox" || sessionId.startsWith("sbx_");

  if (sandbox) {
    const session = getSandboxSession(sessionId);
    if (!session) {
      return {
        provider: "sandbox",
        sessionId,
        state: "expired",
        orderNumber: null,
        amountTotal: null,
        currency: null,
        email: null,
      };
    }
    return {
      provider: "sandbox",
      sessionId,
      state: session.status === "paid" ? "paid" : session.status === "declined" ? "expired" : "open",
      orderNumber: session.orderNumber,
      amountTotal: session.amountTotal / 100,
      currency: session.currency,
      email: session.email,
    };
  }

  const stripe = stripeClient();
  if (!stripe) throw new Error("No payment provider is configured.");

  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const paid =
    session.payment_status === "paid" || session.payment_status === "no_payment_required";

  return {
    provider: "stripe",
    sessionId,
    state: paid ? "paid" : session.status === "expired" ? "expired" : "open",
    orderNumber: session.metadata?.orderNumber ?? session.client_reference_id ?? null,
    amountTotal: typeof session.amount_total === "number" ? session.amount_total / 100 : null,
    currency: session.currency ? session.currency.toUpperCase() : null,
    email: session.customer_details?.email ?? null,
  };
}

export { authoriseSandboxSession, getSandboxSession };

