"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";

interface HeroProps {
  /** Portrait (4:5) crop, used below `lg` where the viewport is a phone. */
  mobileImageSrc?: string;
  /** Landscape (16:9) crop, used from `lg` up. */
  desktopImageSrc?: string;
  title?: string;
  subtitle?: string;
  primaryCtaText?: string;
  primaryCtaLink?: string;
  secondaryCtaText?: string;
  secondaryCtaLink?: string;
  /** Describes the photograph; the headline itself is the visible text. */
  alt?: string;
}

const EASE = [0.32, 0.72, 0, 1] as const;

/**
 * Full-bleed campaign hero, art-directed per breakpoint.
 *
 * The reference swaps the photograph itself on phones — a portrait frame on a
 * handset, a landscape frame on a desktop — rather than cropping one image, so
 * the subject stays whole at both ends of the range. `next/image` has no
 * `<picture>` art direction, so both frames are rendered and the *hidden* one is
 * given a `sizes` of `1px`: the browser then resolves it to the smallest
 * candidate in the srcset instead of downloading a second full-size hero. That
 * keeps the markup monotonic in the DOM (no JS, no `matchMedia`, no layout
 * shift) while only ever fetching one real image.
 *
 * Copy sits in the lower third behind a scrim, in the reference's voice: a serif
 * headline with two ruled links side by side.
 */
export default function Hero({
  mobileImageSrc = "/home/holiday/hero-mobile.jpg",
  desktopImageSrc = "/home/holiday/hero-desktop.jpg",
  title = "You deserve the best.",
  subtitle,
  primaryCtaText = "Shop All",
  primaryCtaLink = "/category/sale",
  secondaryCtaText = "Shop Favourites",
  secondaryCtaLink = "/category/bestsellers",
  alt = "A cognac leather tote resting on a marble ledge beside wrapped gifts",
}: HeroProps) {
  return (
    <section className="w-full bg-canvas">
      <div className="relative aspect-[4/5] w-full overflow-hidden sm:aspect-[3/4] lg:aspect-[16/9]">
        <Image
          src={mobileImageSrc}
          alt={alt}
          fill
          priority
          sizes="(min-width: 1024px) 1px, 100vw"
          className="object-cover object-center lg:hidden"
        />
        <Image
          src={desktopImageSrc}
          alt=""
          fill
          aria-hidden="true"
          sizes="(max-width: 1023px) 1px, 100vw"
          className="hidden object-cover object-center lg:block"
        />

        {/* Legibility scrim — strongest at the bottom where the copy sits */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />

        <div className="absolute inset-x-0 bottom-0 z-10 px-5 pb-11 text-center text-white sm:px-8 sm:pb-14 lg:pb-16">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.1 }}
          >
            <h1 className="headline-serif mx-auto max-w-[12ch] text-[31px] leading-[1.08] sm:max-w-none sm:text-4xl lg:text-[52px]">
              {title}
            </h1>

            {subtitle && (
              <p className="mx-auto mt-3 max-w-[34ch] text-[15px] leading-snug text-white/90 sm:text-base">
                {subtitle}
              </p>
            )}

            <div className="mt-7 flex items-center justify-center gap-9 text-[15px] font-semibold sm:gap-12 sm:text-base">
              <Link href={primaryCtaLink} className="link-rule">
                {primaryCtaText}
              </Link>
              <Link href={secondaryCtaLink} className="link-rule">
                {secondaryCtaText}
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

