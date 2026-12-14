import { NextRequest, NextResponse } from "next/server";
import { DEFAULT_DELIVERY_METHOD, DELIVERY_METHODS } from "@/lib/checkout/delivery";
import type { CheckoutConfig, PaymentMethodId } from "@/lib/checkout/types";
import { DEFAULT_CURRENCY } from "@/lib/money";
import { availablePaymentMethods, unavailablePaymentMethods, isTestMode, paymentProvider, cardPaymentMode } from "@/lib/payments";
import { manualPaymentMethods } from "@/lib/payments/accounts";
import { ORDER_ACCESS_COOKIE } from "@/lib/checkout/order-access";

/**
 * Tells the checkout screen what this deployment can actually do.
 *
 * The payment section renders only what comes back here: an unconfigured
 * deployment gets `methods: []` and offers no way to pay, rather than a card
 * form that would collect details nothing could charge.
 *
 * It is also the only route that publishes the merchant's settlement accounts
 * (Bitcoin address, Zelle recipient, …) — the checkout panels render exactly
 * the strings the server would put on the order, so the shopper can never be
 * told one destination on screen and another in the fine print.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const methods = availablePaymentMethods();
  const manualIds = new Set<PaymentMethodId>(
    methods.filter((method) => method.flow === "manual").map((method) => method.id),
  );

  const config: CheckoutConfig = {
    // Track only a browser that actually has something to track. The old
    // `|| true` made this always-true, so the flag carried no information.
    hasTrackedOrder:
      request.cookies.has("checkout_tracking") || request.cookies.has(ORDER_ACCESS_COOKIE),
    provider: paymentProvider(),
    testMode: isTestMode(),
    methods,
    unavailableMethods: unavailablePaymentMethods(),
    manualPayments: manualPaymentMethods().filter((details) => manualIds.has(details.method)),
    deliveryMethods: [...DELIVERY_METHODS],
    defaultDeliveryMethod: DEFAULT_DELIVERY_METHOD,
    currency: DEFAULT_CURRENCY,
    cardMode: cardPaymentMode(),
  };

  return NextResponse.json(config, {
    headers: { "Cache-Control": "no-store" },
  });
}
