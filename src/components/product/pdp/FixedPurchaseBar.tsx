"use client";

import { stockLabel } from "@/lib/product-variants";
import PurchaseControls, { type AddPhase } from "./PurchaseControls";

/**
 * Fixed bottom purchasing bar.
 *
 * Shown only while the in-page purchasing controls are above the viewport and
 * the footer has not been reached — both conditions are resolved by
 * IntersectionObservers in `ProductDetailClient`. It stays mounted so the
 * slide transition can play in both directions, but is taken out of the tab
 * order and pointer flow while hidden.
 *
 * It is a mirror, not a second source of truth: quantity, colourway, stock and
 * the bag-write state all come from the same state as the inline controls, so
 * choosing "Chocolate" or catching a failed request reads identically in both
 * places.
 */
export default function FixedPurchaseBar({
  visible,
  quantity,
  onQuantityChange,
  onAddToBag,
  onBuyNow,
  phase,
  errorMessage,
  soldOut,
  max,
  colourName,
  inventory,
}: {
  visible: boolean;
  quantity: number;
  onQuantityChange: (next: number) => void;
  onAddToBag: () => void;
  onBuyNow: () => void;
  phase: AddPhase;
  errorMessage?: string | null;
  soldOut: boolean;
  max: number;
  colourName: string;
  inventory: number;
}) {
  const stockTone =
    inventory <= 0 ? "text-sale" : inventory <= 4 ? "text-promo" : "text-muted";

  return (
    <div
      aria-hidden={!visible}
      inert={!visible}
      data-pdp-bar=""
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white shadow-[0_-8px_24px_rgba(0,0,0,0.08)] transition-transform duration-300 ease-out motion-reduce:transition-none ${
        visible ? "translate-y-0" : "pointer-events-none translate-y-full"
      }`}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto w-full max-w-[760px] px-3 py-2.5">
        <p className="mb-1.5 flex items-center gap-1.5 text-[10px] uppercase leading-none tracking-[0.12em]">
          <span className="truncate text-ink" data-pdp-bar-colour="">
            {colourName}
          </span>
          <span aria-hidden="true" className="text-muted">
            ·
          </span>
          <span className={`shrink-0 ${stockTone}`}>{stockLabel(inventory)}</span>
        </p>
        <PurchaseControls
          variant="bar"
          quantity={quantity}
          onQuantityChange={onQuantityChange}
          onAddToBag={onAddToBag}
          onBuyNow={onBuyNow}
          phase={phase}
          errorMessage={errorMessage}
          soldOut={soldOut}
          max={max}
        />
      </div>
    </div>
  );
}
