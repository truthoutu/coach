import React from "react";
import Image from "next/image";
import { imageDeliveryUrl } from "@/lib/image-delivery";
import { formatPrice } from "@/lib/money";

export default function OrderSummary({
  quote,
  totals,
  lineItems,
}: {
  quote?: any;
  totals?: any;
  lineItems?: any;
}) {
  return (
    <section className="mt-8 border-b border-hairline pb-8">
      <h2 className="text-label text-ink mb-6">Order summary</h2>
      <div className="flex gap-4 items-start">
        {quote?.lines.map((line: any) => (
          <div key={line.id} className="flex items-start gap-4">
            {line.image && (
              <Image
                src={imageDeliveryUrl(line.image, { width: 160 })}
                alt={line.name}
                className="h-20 w-16 flex-shrink-0 bg-canvas object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-ink leading-snug">{line.name}</p>
              {line.colourway && (
                <p className="text-[11px] text-muted mt-0.5">Colour: {line.colourway}</p>
              )}
              <p className="text-[11px] text-muted mt-1">Qty {line.quantity}</p>
              <p className="text-[13px] text-ink mt-2">
                {formatPrice(line.lineTotal, totals?.currency ?? "EUR")}
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 space-y-2 text-[13px]">
        <div className="flex justify-between">
          <span className="text-muted">Items total</span>
          <span className="text-ink">
            {formatPrice(totals?.itemsTotal ?? 0, totals?.currency ?? "EUR")}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">Shipping</span>
          <span className="text-ink">
            {totals?.shippingCost ?? 0 > 0
              ? formatPrice(totals.shippingCost, totals?.currency ?? "EUR")
              : "Complimentary"
            }
          </span>
        </div>
        {quote?.discount && (
          <div className="flex justify-between">
            <span className="text-muted">Discount</span>
            <span className="text-ink">−{formatPrice(quote.discount.amount, totals?.currency ?? "EUR")}</span>
          </div>
        )}
        <div className="flex items-baseline justify-between border-t border-hairline pt-3 mt-2">
          <span className="text-label text-ink">Total</span>
          <span className="text-lg text-ink">
            {formatPrice(totals?.total ?? 0, totals?.currency ?? "EUR")}
          </span>
        </div>
      </div>
    </section>
  );
}