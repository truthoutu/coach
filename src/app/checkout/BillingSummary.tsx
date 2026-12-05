import React from "react";
import { formatPrice } from "@/lib/money";

export default function BillingSummary({
  totals,
  quote,
  discountError,
  testMode,
}: {
  totals: any;
  quote?: any;
  discountError?: string | null;
  testMode?: boolean;
}) {
  return (
    <section className="mt-8 border-b border-hairline pb-8">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-4">
          <h2 className="text-label text-ink mb-4">Billing summary</h2>
          <div className="space-y-2 text-[13px]">
            <div className="flex justify-between">
              <span className="text-muted">Items total</span>
              <span className="text-ink">{formatPrice(100, "EUR")}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Shipping</span>
              <span className="text-ink">Complimentary</span>
            </div>
            {quote?.discount && (
              <div className="flex justify-between">
                <span className="text-muted">Discount</span>
                <span className="text-ink">−{formatPrice(quote.discount.amount, "EUR")}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-hairline pt-3">
              <span className="text-label text-ink">Total</span>
              <span className="text-lg text-ink">{formatPrice(200, "EUR")}</span>
            </div>
          </div>
        </div>

        {testMode && (
          <div className="border border-hairline bg-canvas p-3">
            <p className="text-[11px] text-muted">
              Test mode — using sandbox payment provider. No real money will be charged.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}