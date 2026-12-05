"use client";

import { AlertCircle, Check } from "lucide-react";
import QuantityStepper from "./QuantityStepper";

/** State of the bag write itself — not of a decorative timeout. */
export type AddPhase = "idle" | "loading" | "success" | "error";

export interface PurchaseControlProps {
  quantity: number;
  onQuantityChange: (next: number) => void;
  onAddToBag: () => void;
  onBuyNow: () => void;
  phase: AddPhase;
  /** Inline message rendered when `phase === "error"`. */
  errorMessage?: string | null;
  soldOut: boolean;
  max: number;
  /**
   * `stack` — the two equal halves used beside the gallery (black Add to Bag
   * with the stepper built into it, white Buy Now).
   * `bar` — the fixed bottom bar, where the stepper is its own bordered cell.
   */
  variant?: "stack" | "bar";
}

/**
 * The two purchasing buttons.
 *
 * Add to Bag reports the truth: it turns green while the bag request is in
 * flight, then either confirms (and the header count moves in the same commit)
 * or returns to black with the reason underneath. The geometry never changes —
 * the label swaps inside a fixed-height button, so nothing on the page reflows
 * while it is busy.
 */
export default function PurchaseControls({
  quantity,
  onQuantityChange,
  onAddToBag,
  onBuyNow,
  phase,
  errorMessage,
  soldOut,
  max,
  variant = "stack",
}: PurchaseControlProps) {
  const busy = phase === "loading";
  const blocked = soldOut || busy;

  const label = soldOut
    ? "Sold Out"
    : busy
      ? "Adding to Bag"
      : phase === "success"
        ? "Added"
        : "Add to Bag";

  const addTone = soldOut
    ? "cursor-not-allowed bg-ink/35 text-white"
    : busy
      ? "cursor-wait bg-[#087653] text-white"
      : "cursor-pointer bg-ink text-white hover:opacity-85";

  const errorNotice =
    phase === "error" && errorMessage ? (
      <p
        data-pdp-error=""
        role="alert"
        className="mt-2 flex items-start gap-1.5 text-[11.5px] leading-snug text-alert"
      >
        <AlertCircle
          className="mt-[1px] h-3.5 w-3.5 shrink-0"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>{errorMessage}</span>
      </p>
    ) : null;

  const buyTone = soldOut
    ? "cursor-not-allowed border-ink/30 text-ink/40"
    : busy
      ? "cursor-wait border-ink/30 text-ink/50"
      : "cursor-pointer border-ink text-ink hover:bg-ink hover:text-white";

  const addCell = (
    <div
      data-pdp-add=""
      data-phase={phase}
      aria-busy={busy}
      className={`flex h-[66px] items-stretch overflow-hidden rounded-[3px] transition-colors duration-200 ${addTone}`}
    >
      <div className="flex items-stretch border-r border-white/25 pl-0.5 sm:pl-1">
        <QuantityStepper
          quantity={quantity}
          onChange={onQuantityChange}
          max={max}
          disabled={blocked}
          tone="dark"
          label="Quantity"
        />
      </div>
      <button
        type="button"
        onClick={onAddToBag}
        disabled={blocked}
        className="flex min-w-0 flex-1 items-center justify-center gap-1 px-1 text-[9px] font-semibold uppercase leading-none tracking-[0.05em] sm:text-[10.5px] sm:tracking-[0.12em]"
      >
        {phase === "success" && (
          <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        )}
        <span className="whitespace-nowrap" aria-live="polite">
          {label}
        </span>
      </button>
    </div>
  );

  const buyCell = (
    <button
      type="button"
      onClick={onBuyNow}
      disabled={blocked}
      className={`flex h-[66px] w-full items-center justify-center rounded-[3px] border bg-white text-[10.5px] font-semibold uppercase leading-none tracking-[0.12em] transition-colors ${buyTone}`}
    >
      Buy Now
    </button>
  );

  if (variant === "bar") {
    return (
      <div>
        <div className="flex items-stretch gap-2">
          <div className="h-[50px] shrink-0">
            <QuantityStepper
              quantity={quantity}
              onChange={onQuantityChange}
              max={max}
              disabled={blocked}
              tone="light"
              label="Quantity"
            />
          </div>
          <button
            type="button"
            onClick={onAddToBag}
            disabled={blocked}
            data-phase={phase}
            aria-busy={busy}
            className={`flex h-[50px] min-w-0 flex-1 items-center justify-center gap-1 rounded-[3px] px-2 text-[10px] font-semibold uppercase leading-none tracking-[0.1em] transition-colors duration-200 ${addTone}`}
          >
            {phase === "success" && (
              <Check className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
            )}
            <span className="truncate" aria-live="polite">
              {label}
            </span>
          </button>
          <button
            type="button"
            onClick={onBuyNow}
            disabled={blocked}
            className={`flex h-[50px] min-w-0 flex-1 items-center justify-center rounded-[3px] border bg-white px-2 text-[10px] font-semibold uppercase leading-none tracking-[0.1em] transition-colors ${buyTone}`}
          >
            <span className="truncate">Buy Now</span>
          </button>
        </div>
        {errorNotice}
      </div>
    );
  }

  return (
    <div>
      <div className="grid grid-cols-2 items-stretch gap-2.5">
        {addCell}
        {buyCell}
      </div>
      {errorNotice}
    </div>
  );
}
