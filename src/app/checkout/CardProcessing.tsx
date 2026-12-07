"use client";

/**
 * CardProcessing — full-screen acknowledgement shown after the shopper submits
 * a card order in manual-capture mode. It walks through the real steps only:
 *   1. Securing card details
 *   2. Sending to our payment team
 *   3. Awaiting manual verification
 *   4. Order queued for confirmation
 *
 * It deliberately never claims that an issuing bank or 3-D Secure check ran:
 * the charge is taken manually by our team before admin confirms the order.
 * ~3 s total, shorter on prefers-reduced-motion.
 */

import { useEffect, useState } from "react";
import { Loader2, CheckCircle2 } from "lucide-react";

interface CardProcessingProps {
  amount: number;
  currency: string;
  cardLast4: string;
  cardBrand: string;
  onDone: () => void;
}

const STEPS = [
  { label: "Securing card details", duration: 600 },
  { label: "Sending to our payment team", duration: 800 },
  { label: "Awaiting manual verification", duration: 700 },
  { label: "Order queued for confirmation", duration: 500 },
];

export default function CardProcessing({
  amount,
  currency,
  cardLast4,
  cardBrand,
  onDone,
}: CardProcessingProps) {
  const [completedSteps, setCompletedSteps] = useState(-1);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onDone();
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    let index = -1;

    function runStep() {
      index++;
      if (index >= STEPS.length) {
        timer = setTimeout(onDone, 200);
        return;
      }
      setCompletedSteps(index);
      timer = setTimeout(runStep, STEPS[index].duration);
    }

    timer = setTimeout(runStep, 100);
    return () => clearTimeout(timer);
  }, [onDone]);

  const isReduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white/95 backdrop-blur-sm"
      role="status"
      aria-live="polite"
    >
      <div className="mx-auto w-full max-w-sm space-y-8 px-6 text-center">
        {/* Amount + card summary */}
        <div>
          <p className="text-[13px] text-neutral-600">
            Submitting your card details for{" "}
            <span className="font-bold text-black">
              {amount.toFixed(2)} {currency}
            </span>
          </p>
          <p className="mt-1 text-[12px] text-neutral-500">
            {cardBrand} ···· {cardLast4}
          </p>
        </div>

        {/* Steps */}
        <div className="space-y-3">
          {STEPS.map((step, i) => {
            const done = i <= completedSteps;
            const active = i === completedSteps + 1;
            return (
              <div
                key={step.label}
                className={`flex items-center gap-3 text-left transition-opacity duration-300 ${
                  done ? "opacity-100" : active ? "opacity-100" : "opacity-40"
                }`}
              >
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center">
                  {done ? (
                    <CheckCircle2 size={20} className="text-emerald-600" />
                  ) : active ? (
                    <Loader2
                      size={20}
                      className="animate-spin text-neutral-400"
                    />
                  ) : (
                    <div className="h-6 w-6 rounded-full border border-neutral-300" />
                  )}
                </span>
                <span
                  className={`text-[12px] ${
                    done ? "text-emerald-700 font-semibold" : "text-neutral-600"
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Progress bar */}
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200">
          <div
            className="h-full rounded-full bg-black transition-all duration-700"
            style={{
              width: `${((completedSteps + 1) / STEPS.length) * 100}%`,
            }}
          />
        </div>

        <p className="text-[11px] text-neutral-400">
          {isReduced ? "Submitting…" : "Your order page will update once our team verifies the payment."}
        </p>
      </div>
    </div>
  );
}