"use client";

import Image from "next/image";
import { imageDeliveryUrl } from "@/lib/image-delivery";
import { hexForColourName } from "@/lib/colour-names";
import type { Colourway } from "@/lib/product-variants";

/**
 * Colourway selector.
 *
 * Each thumbnail is the product's own photograph of that colourway — selecting
 * one swaps the gallery, SKU, price and stock, so there is no hue-shifted copy
 * of a single image pretending to be another colour. A style stocked in one
 * colour still renders one selectable thumbnail (with the selected border), so
 * the control reads the same whether a product has one colour or many.
 */
export default function ProductVariants({
  colourways,
  selected,
  onSelect,
}: {
  colourways: Colourway[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const current = colourways[Math.min(Math.max(selected, 0), colourways.length - 1)];

  return (
    <div className="mt-6" data-pdp-colourways="">
      <div className="flex flex-wrap items-center gap-2.5" role="radiogroup" aria-label="Colour">
        {colourways.map((colourway, index) => {
          const active = index === selected;
          const thumb = colourway.images[0];
          return (
            <button
              key={colourway.key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelect(index)}
              data-colourway={colourway.key}
              aria-label={`${colourway.name}${active ? " (selected)" : ""}`}
              title={colourway.name}
              className={`relative h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded-[2px] bg-shop transition-all ${
                active
                  ? "border-2 border-ink"
                  : "border border-black/10 hover:border-ink/40"
              }`}
            >
              {thumb ? (
                <Image src={imageDeliveryUrl(thumb, { width: 64 })} alt="" fill sizes="64px" className="object-contain" />
              ) : (
                <span
                  aria-hidden="true"
                  className="block h-full w-full"
                  style={{ backgroundColor: hexForColourName(colourway.name) }}
                />
              )}
            </button>
          );
        })}
      </div>

      <p className="mt-2.5 text-[12.5px] text-ink" aria-live="polite">
        Colour: <span className="text-muted">{current?.name ?? "As shown"}</span>
      </p>
    </div>
  );
}
