"use client";

import { useEffect, useState } from "react";
import { cardBrandLabel, cardDigits, formatCardNumber } from "@/lib/checkout/card";

interface CardPreviewProps {
  number: string;
  name: string;
  expiry: string;
  cvc: string;
  brand: string;
  error?: boolean;
}

export default function CardPreview({ number, name, expiry, cvc, brand, error }: CardPreviewProps) {
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    const onFocus = (event: FocusEvent) => setFlipped((event.target as HTMLElement | null)?.id === "card-cvc");
    const onBlur = () => setFlipped(false);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    return () => { document.removeEventListener("focusin", onFocus); document.removeEventListener("focusout", onBlur); };
  }, []);

  const displayNumber = formatCardNumber(number).padEnd(19, "•");
  const displayCvc = cardDigits(cvc, 4).padEnd(brand === "American Express" ? 4 : 3, "•");

  /**
   * Network-aware artwork. The shopper sees their own card colours while typing,
   * and the admin summary uses the same brand language. These are CSS colours,
   * not copied logos or external assets.
   */
  const theme = (() => {
    switch (brand) {
      case "Visa": return { front: "linear-gradient(135deg, #0a1f5c 0%, #1a1f71 55%, #0d1447 100%)", back: "linear-gradient(135deg, #101a54 0%, #1a1f71 100%)", chip: "linear-gradient(135deg, #f6d365, #d4a017)" };
      case "Mastercard": return { front: "linear-gradient(135deg, #2a2a2a 0%, #1a1a1a 55%, #111 100%)", back: "linear-gradient(135deg, #333 0%, #111 100%)", chip: "linear-gradient(135deg, #f6d365, #d4a017)" };
      case "American Express": return { front: "linear-gradient(135deg, #0a5ea8 0%, #1e77bf 55%, #07508f 100%)", back: "linear-gradient(135deg, #07508f 0%, #1e77bf 100%)", chip: "linear-gradient(135deg, #e8eef5, #aab8c6)" };
      case "Discover": return { front: "linear-gradient(135deg, #e8660d 0%, #f28c28 55%, #c95409 100%)", back: "linear-gradient(135deg, #c95409 0%, #f28c28 100%)", chip: "linear-gradient(135deg, #f6d365, #d4a017)" };
      default: return { front: "linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 50%, #1a1a1a 100%)", back: "linear-gradient(135deg, #242424 0%, #111 100%)", chip: "linear-gradient(135deg, #e9c46a, #b8860b)" };
    }
  })();
  return (
    <div className={`h-[200px] w-full max-w-[340px] ${error ? "animate-shake" : ""}`} style={{ perspective: "1000px" }}>
      <div className="relative h-full w-full transition-transform duration-500" style={{ transformStyle: "preserve-3d", transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)" }}>
        <div className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-xl p-5 text-white shadow-lg" style={{ background: theme.front, backfaceVisibility: "hidden" }}>
          <div className="flex items-start justify-between">
            <span className="text-[14px] font-bold tracking-wider">COACH</span>
            <span className="font-mono text-[11px] font-bold tracking-wide text-white">{brand || cardBrandLabel(number)}</span>
          </div>
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-14 rounded-md border border-black/20 shadow-inner" style={{ background: theme.chip }}><div className="mx-auto mt-2 h-5 w-8 rounded-sm border border-black/20" /></div>
              <span className="font-mono text-[15px] tracking-[0.15em]">{displayNumber}</span>
            </div>
            <div className="flex items-end justify-between">
              <div><p className="text-[9px] uppercase tracking-[0.16em] text-white/60">Cardholder</p><p className="text-[13px] uppercase tracking-wide">{name || "YOUR NAME"}</p></div>
              <div className="text-right"><p className="text-[9px] uppercase tracking-[0.16em] text-white/60">Valid thru</p><p className="font-mono text-[13px]">{expiry || "MM/YY"}</p></div>
            </div>
          </div>
        </div>
        <div className="absolute inset-0 flex flex-col justify-center rounded-xl p-5 text-white shadow-lg" style={{ background: theme.back, backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}>
          <div className="-mx-5 h-10 bg-black" />
          <p className="mt-4 text-center text-[9px] uppercase tracking-[0.16em] text-white/60">Security code</p>
          <p className="mt-1 text-center font-mono text-[22px] tracking-[0.2em]">{displayCvc}</p>
          <p className="mt-5 text-center text-[9px] uppercase tracking-[0.16em] text-white/50">COACH secure payment</p>
        </div>
      </div>
    </div>
  );
}
