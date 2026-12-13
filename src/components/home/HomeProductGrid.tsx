"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { imageDeliveryUrl } from "@/lib/image-delivery";

interface GridProduct {
  id: string;
  slug?: string;
  name: string;
  image: string;
}

const PLACEHOLDER_COUNT = 4;

/**
 * Full-bleed "Shop Now" band beneath the hero, driven by the catalogue.
 *
 * `grid-cols-2 lg:grid-cols-4` with `gap-0` and no container: the tiles butt
 * straight against each other, so there is no gutter that could draw a seam
 * between two images and no frame that could read as a card. Each tile is
 * `aspect-[3/4]` with the photograph cropped to fill it (`object-cover`), and
 * the label sits on the ground beneath the image.
 *
 * Self-fetches the same /api/products payload the carousel uses (demo rows when
 * no database is configured) so the section stays resilient and the page keeps
 * prerendering.
 */
export default function HomeProductGrid() {
  const [products, setProducts] = useState<GridProduct[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function loadProducts() {
      try {
        const res = await fetch("/api/products");
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !Array.isArray(data)) return;
        setProducts(data.slice(0, PLACEHOLDER_COUNT));
      } catch (err) {
        console.error("Failed to load products for the homepage grid:", err);
      }
    }

    loadProducts();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="sheet" aria-label="Shop the collection">
      <ul className="grid grid-cols-2 gap-0 lg:grid-cols-4">
        {products.length > 0
          ? products.map((product, index) => (
              <li key={product.id} className="image-tile">
                <Link href={product.slug ? `/bag/${product.slug}` : `/product/${product.id}`} className="group block h-full">
                  <span className="relative block aspect-[3/4] w-full overflow-hidden">
                    <Image
                      src={imageDeliveryUrl(product.image, { width: 720 })}
                      alt={product.name}
                      fill
                      priority={index < 2}
                      sizes="(max-width: 1023px) 50vw, 25vw"
                      className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.02]"
                    />
                  </span>
                  <span className="block py-5 text-center sm:py-6">
                    <span className="link-rule text-[12.5px] text-ink sm:text-[14.5px]">
                      Shop Now
                    </span>
                  </span>
                </Link>
              </li>
            ))
          : Array.from({ length: PLACEHOLDER_COUNT }).map((_, index) => (
              <li key={`skeleton-${index}`} className="image-tile" aria-hidden="true">
                <div className="aspect-[3/4] w-full animate-pulse bg-black/5" />
                <div className="py-5 text-center sm:py-6">
                  <span className="text-[12.5px] text-transparent sm:text-[14.5px]">
                    Shop Now
                  </span>
                </div>
              </li>
            ))}
      </ul>
    </section>
  );
}
