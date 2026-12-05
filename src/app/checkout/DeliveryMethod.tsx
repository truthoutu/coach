import React from "react";
import { DELIVERY_METHODS } from "@/lib/checkout/delivery";
import { formatPrice } from "@/lib/money";

export default function DeliveryMethod({
  deliveryMethodId,
  onSelect,
}: {
  deliveryMethodId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <section className="mt-8 border-b border-hairline pb-8">
      <h2 className="text-label text-ink mb-6">Delivery method</h2>
      <div className="space-y-3">
        {DELIVERY_METHODS.map((method) => (
          <div
            key={method.id}
            className={`flex items-center gap-4 border border-hairline p-4 cursor-pointer hover:bg-canvas transition-colors ${deliveryMethodId === method.id ? "border-ink" : "border-hairline"}`}
            onClick={() => onSelect(method.id)}
          >
            <input
              type="radio"
              checked={deliveryMethodId === method.id}
              onChange={() => onSelect(method.id)}
              className="text-ink focus:ring-0 shrink-0"
            />
            <div>
              <p className="text-[13px] font-medium text-ink">{method.label}</p>
              <p className="text-[11px] text-muted mt-0.5">{method.description}</p>
              <p className="text-[11px] text-muted mt-1">
                {method.minDays === method.maxDays
                  ? `${method.minDays} business day`
                  : `${method.minDays}–${method.maxDays} business days`}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[13px] font-medium text-ink">
                {method.price > 0 ? formatPrice(method.price, "EUR") : "Complimentary"}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}