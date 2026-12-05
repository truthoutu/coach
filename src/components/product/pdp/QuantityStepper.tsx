"use client";

import { Minus, Plus } from "lucide-react";

/**
 * Quantity stepper. Sits inside the black Add to Bag button on the product
 * page (`tone="dark"`, borderless, white glyphs) and inside a hairline box in
 * the fixed purchase bar (`tone="light"`). Both read the same quantity state,
 * so changing it in either place moves both controls.
 */
export default function QuantityStepper({
  quantity,
  onChange,
  max = 99,
  disabled = false,
  tone = "light",
  label = "Quantity",
}: {
  quantity: number;
  onChange: (next: number) => void;
  max?: number;
  disabled?: boolean;
  tone?: "dark" | "light";
  label?: string;
}) {
  const dark = tone === "dark";
  const buttonTone = dark
    ? "text-white/85 hover:text-white disabled:text-white/30"
    : "text-ink hover:bg-canvas disabled:text-ink/25";

  return (
    <div
      className={`flex h-full items-stretch ${dark ? "" : "border border-ink bg-white"}`}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        onClick={() => onChange(Math.max(1, quantity - 1))}
        disabled={disabled || quantity <= 1}
        aria-label="Decrease quantity"
        className={`flex w-[26px] cursor-pointer items-center justify-center transition-colors disabled:cursor-not-allowed sm:w-[28px] ${buttonTone}`}
      >
        <Minus className="h-[13px] w-[13px]" strokeWidth={2} aria-hidden="true" />
      </button>
      <span
        className={`flex w-[18px] items-center justify-center text-[13px] tabular-nums sm:w-[20px] ${
          dark ? "text-white" : "text-ink"
        }`}
        aria-live="polite"
      >
        {quantity}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, quantity + 1))}
        disabled={disabled || quantity >= max}
        aria-label="Increase quantity"
        className={`flex w-[26px] cursor-pointer items-center justify-center transition-colors disabled:cursor-not-allowed sm:w-[28px] ${buttonTone}`}
      >
        <Plus className="h-[13px] w-[13px]" strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}
