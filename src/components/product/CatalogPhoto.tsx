"use client";

import Image from "next/image";
import { useState } from "react";
import { imageDeliveryUrl, optimizerEnabled } from "@/lib/image-delivery";

interface CatalogPhotoProps {
  src?: string;
  alternatives?: string[];
  alt: string;
  sizes: string;
  priority?: boolean;
  eager?: boolean;
}

/**
 * Catalog image with a two-stage fallback.
 *
 * Stage 1 is `next/image` (optimized, responsive `srcset`). Stage 2 is a plain
 * `<img>` pointed straight at the source CDN. The fallback exists because the
 * optimizer can be unavailable for reasons that have nothing to do with the
 * photograph: on Vercel's Hobby plan image transformations are capped at 5K a
 * month and, once spent, every uncached `/_next/image` request returns
 * **402 Payment Required** until the next billing period. That is a site-wide
 * outage of every product photo, and it is silent — the image simply does not
 * paint. When that happens the CDN still serves the bytes perfectly well, so
 * we stop asking the optimizer and fetch the original.
 *
 * Scene7 (the upstream catalog CDN) does its own resizing, so the fallback URL
 * is sized and WebP-encoded server-side and does not ship a full-resolution
 * original: 68 KB becomes 17 KB.
 */
export default function CatalogPhoto({ src, alternatives = [], alt, sizes, priority, eager }: CatalogPhotoProps) {
  const [failed, setFailed] = useState<string[]>([]);
  const [bypassOptimizer, setBypassOptimizer] = useState(false);

  const source = [src, ...alternatives].find((url) => url && !failed.includes(url));
  if (!source) {
    return <span className="absolute inset-0 grid place-items-center px-2 text-center text-xs text-muted">Photo unavailable</span>;
  }

  // `sizes` is a media-query string; for the direct CDN URL we only need a
  // sensible single width, so take the largest candidate it advertises.
  const widest = Number(/(\d+)w/g.exec(sizes)?.[1] ?? 0) || 1200;
  const fallbackSrc = imageDeliveryUrl(source, { width: widest });

  // Server-side decision first: if the optimizer is not enabled for this
  // deployment, never emit a `/_next/image` URL at all. The client-side retry
  // below then only matters for the case where the optimizer *is* enabled but
  // its quota runs out mid-period.
  const direct = bypassOptimizer || !optimizerEnabled();

  const handleError = () => {
    // First failure: the optimizer refused it. Retry against the CDN directly
    // before giving up on this URL entirely.
    if (!bypassOptimizer) {
      setBypassOptimizer(true);
      return;
    }
    setFailed((failedUrls) => [...failedUrls, source]);
  };

  if (direct) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fallbackSrc}
        alt={alt}
        draggable={false}
        loading={priority ? "eager" : eager ? "eager" : "lazy"}
        decoding="async"
        className="absolute inset-0 h-full w-full object-contain"
        onError={handleError}
      />
    );
  }

  return (
    <Image src={source} alt={alt} fill sizes={sizes} preload={priority}
      loading={priority ? undefined : eager ? "eager" : "lazy"} draggable={false}
      className="object-contain" onError={handleError} />
  );
}
