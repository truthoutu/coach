"use client";

import Image from "next/image";
import { imageDeliveryUrl } from "@/lib/image-delivery";
import Link from "next/link";
import { Check, ChevronLeft, Star } from "lucide-react";
import type { AddPhase } from "./PurchaseControls";

/**
 * Compact light product header.
 *
 * Slides in under the fixed charcoal bar once the in-page title block has
 * scrolled away, and slides back out when it returns. `top` clears both the
 * 59px brand bar and, from `lg`, the 44px category row that sticks beneath it.
 *
 * It duplicates only the essentials — back route, thumbnail, name, price,
 * rating and a short Add to Bag — so the customer never loses their place.
 */
export default function StickyProductHeader({
  visible,
  name,
  variantName,
  priceLabel,
  image,
  rating,
  reviewCount,
  backHref,
  onAddToBag,
  phase,
  soldOut,
}: {
  visible: boolean;
  name: string;
  variantName?: string | null;
  priceLabel: string;
  image: string;
  rating: number;
  reviewCount: number;
  backHref: string;
  onAddToBag: () => void;
  phase: AddPhase;
  soldOut: boolean;
}) {
  const busy = phase === "loading";
  const addTone =
    soldOut || busy
      ? `cursor-not-allowed text-white ${soldOut ? "bg-ink/35" : "bg-[#087653]"}`
      : "cursor-pointer bg-ink text-white hover:opacity-85";
  const addLabel = soldOut
    ? "Sold Out"
    : busy
      ? "Adding"
      : phase === "success"
        ? "Added"
        : "Add to Bag";
  return (
    <div
      aria-hidden={!visible}
      inert={!visible}
      data-pdp-header=""
      className={`fixed inset-x-0 top-[59px] z-40 border-b border-line bg-white transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none lg:top-[103px] ${
        visible
          ? "translate-y-0 opacity-100"
          : "pointer-events-none -translate-y-full opacity-0"
      }`}
    >
      <div className="mx-auto flex h-[56px] max-w-[1440px] items-center gap-3 px-3 sm:px-5 lg:px-8">
        <Link
          href={backHref}
          aria-label="Back to collection"
          className="-ml-1 flex h-8 w-8 shrink-0 items-center justify-center text-ink transition-opacity hover:opacity-60"
        >
          <ChevronLeft className="h-[19px] w-[19px]" strokeWidth={1.5} aria-hidden="true" />
        </Link>

        {image && (
          <span className="relative h-[42px] w-[34px] shrink-0 overflow-hidden bg-shop">
            <Image src={imageDeliveryUrl(image, { width: 96 })} alt="" fill sizes="34px" className="object-cover" />
          </span>
        )}

        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold leading-tight text-ink">
            {name}
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] leading-none text-muted">
            <span className="text-ink">{priceLabel}</span>
            {variantName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{variantName}</span>
              </>
            )}
            {reviewCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <Star
                  className="h-3 w-3 fill-current text-ink"
                  strokeWidth={0}
                  aria-hidden="true"
                />
                <span>{rating.toFixed(1)}</span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onAddToBag}
          disabled={soldOut || busy}
          aria-busy={busy}
          className={`flex h-9 shrink-0 items-center justify-center gap-1 rounded-[3px] px-3.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] transition-colors duration-200 sm:px-4 ${addTone}`}
        >
          {phase === "success" && (
            <Check className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
          )}
          <span className="whitespace-nowrap" aria-live="polite">
            {addLabel}
          </span>
        </button>
      </div>
    </div>
  );
}
