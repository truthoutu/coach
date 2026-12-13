"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import CatalogPhoto from "./CatalogPhoto";
import { useCart } from "@/context/CartContext";
import { formatPrice } from "@/lib/money";
import { Check } from "lucide-react";

import { WishlistToggle } from "@/components/layout/WishlistButton";

export interface ProductCardData {
  id: string;
  /**
   * Canonical URL key. `/product/<id>` 308s to `/bag/<slug>`, so linking the
   * id means every card click takes a redirect hop and hands the crawler a URL
   * that immediately bounces. Optional only because a few callers still build
   * cards from a cart line that never stored the slug.
   */
  slug?: string;
  name: string;
  price: number;
  priceLabel: string;
  image: string;
  /** Full image list — when a second image exists it is revealed on hover. */
  images?: string[];
  compareAtPriceLabel?: string | null;
  isNew?: boolean;
  category?: string;
  subcategory?: string | null;
  description?: string | null;
  inventory?: number;
  colors?: { name: string; image?: string }[];
}

interface ProductCardProps extends ProductCardData {
  /** Eager-load the image (for above-the-fold carousel items). */
  priority?: boolean;
  collectionCard?: boolean;
  /** Hide the quick-add affordance (e.g. inside search results). */
  compact?: boolean;
  /** Force the sold-out state (when inventory is known server-side). */
  soldOut?: boolean;
}

/**
 * Storefront product card: 3:4 editorial image, hover second-image reveal,
 * quiet "New" tag, desktop-only quick add (existing cart flow), and
 * sale pricing in the reference's red treatment.
 */
export default function ProductCard({
  id,
  slug,
  name,
  price,
  priceLabel,
  image,
  images,
  compareAtPriceLabel,
  isNew,
  category,
  colors = [],
  soldOut = false,
  priority = false,
  compact = false,
  collectionCard = false,
}: ProductCardProps) {
  const { addToCart } = useCart();
  const [added, setAdded] = useState(false);

  const slides = Array.from(new Set([image, ...(images ?? [])].filter(Boolean)));
  const track = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(0);

  const unavailable = soldOut;

  // Prefer the slug: it is the canonical URL and carries the search term.
  const href = slug ? `/bag/${slug}` : `/product/${id}`;

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (unavailable) return;
    addToCart({
      id,
      productId: id,
      name,
      price,
      priceLabel: priceLabel || formatPrice(price),
      image,
      category,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
  };

  const onSale = Boolean(compareAtPriceLabel);

  return (
    <div className="group relative flex min-w-0 flex-col" data-collection-card={collectionCard || undefined}>
      {/* Image */}
      <div className="relative">
        <div ref={track} className="card-track" aria-label={name + " images"}
          onScroll={(event) => {
            const node = event.currentTarget;
            setPosition(Math.round(node.scrollLeft / node.clientWidth));
          }}>
          {(slides.length ? slides : [""]).map((src, index) => (
            <Link href={href} key={src} aria-label={name} tabIndex={index === position ? 0 : -1}
              className="relative block aspect-[3/4] w-full shrink-0 snap-start bg-shop">
              <CatalogPhoto src={src} alternatives={slides} alt={name} sizes="(max-width: 767px) 50vw, 25vw" priority={priority && index === 0} />
            </Link>
          ))}
        </div>
        {slides.length > 1 && <div className="flex justify-center" aria-label="Choose product image">
          {slides.map((src, index) => (
            <button type="button" key={src} aria-label={`Show image ${index + 1} of ${name}`} aria-pressed={position === index}
              className="flex h-6 w-7 items-center" onClick={() => track.current?.scrollTo({ left: index * track.current.clientWidth })}>
              <span className={position === index ? "h-0.5 w-full bg-black" : "h-0.5 w-full bg-black/20"} />
            </button>
          ))}
        </div>}
        <div className="card-badges">
        {unavailable ? (
          <span className="absolute top-3 left-3 bg-white/95 px-2.5 py-1.5 text-[9.5px] font-medium uppercase tracking-[0.16em] text-ink">
            Sold Out
          </span>
        ) : (
          <>
            {isNew && (
              <span className="absolute top-3 left-3 bg-white/95 px-2.5 py-1.5 text-[9.5px] font-medium uppercase tracking-[0.16em] text-ink">
                New
              </span>
            )}
            {onSale && (
              <span className="absolute top-10 left-3 bg-white/95 px-2.5 py-1.5 text-[9.5px] font-medium uppercase tracking-[0.16em] text-sale">
                Sale
              </span>
            )}
          </>
        )}

        </div>

        {/* Quick add — desktop hover only */}
        {!compact && (
          <div className="absolute bottom-3 left-3 right-3 hidden lg:block opacity-0 translate-y-2 transition-all duration-300 ease-out group-hover:opacity-100 group-hover:translate-y-0">
            <button
              type="button"
              onClick={handleQuickAdd}
              disabled={unavailable}
              className="w-full bg-white/95 backdrop-blur-sm text-ink border border-hairline py-3 text-[10.5px] font-medium uppercase tracking-[0.16em] hover:bg-ink hover:text-white hover:border-ink transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {added ? (
                <span className="inline-flex items-center gap-2">
                  <Check size={13} /> Added to Bag
                </span>
              ) : unavailable ? (
                "Sold Out"
              ) : (
                "Quick Add"
              )}
            </button>
          </div>
        )}
      </div>

      <div className="card-caption px-1 pt-2 text-center text-sm leading-snug">
        <h3><Link title={name} href={href}>{name}</Link></h3>
        {colors.length > 0 && <ul className="mt-2 flex justify-center gap-1" aria-label="Available colors">
          {colors.map((color) => <li key={color.name} title={color.name} className="relative grid h-7 min-w-7 place-items-center overflow-hidden border border-hairline">
            {color.image ? <CatalogPhoto src={color.image} alt={color.name} sizes="28px" /> : color.name}
          </li>)}
        </ul>}
        <p className="mt-1">{priceLabel} {compareAtPriceLabel && <del className="text-muted">{compareAtPriceLabel}</del>}</p>
        {collectionCard && <Link className="card-detail-link" href={href} aria-label={`View details for ${name}`}>View details</Link>}
      </div>
      <WishlistToggle productId={id} productName={name} className="absolute right-2 top-2 z-10" />
    </div>
  );
}
