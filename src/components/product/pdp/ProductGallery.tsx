"use client";

import React, { useEffect, useRef, useState } from "react";
import CatalogPhoto from "../CatalogPhoto";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface ProductGalleryProps {
  images: string[];
  name: string;
  index: number;
  onIndexChange: (next: number) => void;
}

/**
 * Product gallery: one full-bleed light-grey stage, a large isolated image,
 * arrow controls, pointer/touch swiping and an eased slide transition.
 *
 * - The stage is the section background (`--color-shop`); the image carries no
 *   border, plate, radius or inset margin of its own.
 * - `touch-action: pan-y` keeps vertical page scrolling native while
 *   horizontal pointer moves are captured for the swipe.
 * - The track is a single transform, so a swipe that does not pass the
 *   threshold eases back to the current image instead of snapping abruptly.
 */
export default function ProductGallery({
  images,
  name,
  index,
  onIndexChange,
}: ProductGalleryProps) {
  const slides = images.length > 0 ? images : [""];
  const count = slides.length;
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<number | null>(null);
  const zoom = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);

  /**
   * Colourway change = new image set. A slide transition would smear one
   * colourway across the other, so the stage dips to the backdrop grey and the
   * new photographs fade back in — the same gesture as the arrows, nothing that
   * looks like a filter being applied.
   */
  const setKey = slides.join("|");
  const [fading, setFading] = useState(false);
  const lastSetKey = useRef(setKey);

  useEffect(() => {
    if (setKey === lastSetKey.current) return;
    lastSetKey.current = setKey;
    setFading(true);
    const timer = window.setTimeout(() => setFading(false), 160);
    return () => window.clearTimeout(timer);
  }, [setKey]);

  const go = (next: number) => {
    const clamped = Math.max(0, Math.min(count - 1, next));
    if (clamped !== index) onIndexChange(clamped);
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (count < 2) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // Never hijack a press that started on the arrows/dots: pointer capture on
    // the stage would retarget pointerup and swallow the click.
    if ((event.target as HTMLElement).closest("button")) return;
    dragStart.current = event.clientX;
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent) => {
    if (dragStart.current === null) return;
    setDx(event.clientX - dragStart.current);
  };

  const endDrag = () => {
    if (dragStart.current === null) return;
    const width = viewport.current?.clientWidth ?? 320;
    const threshold = Math.min(64, width * 0.16);
    if (dx <= -threshold) go(index + 1);
    else if (dx >= threshold) go(index - 1);
    dragStart.current = null;
    setDragging(false);
    setDx(0);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      go(index + 1);
    }
  };

  return (
    <div
      className="relative"
      role="group"
      aria-roledescription="carousel"
      aria-label={`${name} images`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      data-pdp-gallery=""
    >
      <div
        ref={viewport}
        className="relative aspect-[4/5] w-full overflow-hidden bg-shop lg:aspect-[3/4]"
        style={{ touchAction: "pan-y pinch-zoom" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={endDrag}
      >
        <div
          className="flex h-full w-full"
          style={{
            transform: `translate3d(calc(${-index * 100}% + ${dx}px), 0, 0)`,
            opacity: fading ? 0 : 1,
            transition: dragging
              ? "opacity 160ms ease"
              : "transform 520ms cubic-bezier(0.22, 0.61, 0.36, 1), opacity 160ms ease",
          }}
        >
          {slides.map((src, slideIndex) => (
            <div
              key={`${src}-${slideIndex}`}
              className="relative h-full w-full shrink-0"
              aria-hidden={slideIndex !== index}
            >
              <CatalogPhoto src={src} alternatives={images}
                alt={slideIndex === index ? name + ", image " + (slideIndex + 1) : ""}
                sizes="(max-width: 1023px) 100vw, 50vw" priority={slideIndex === 0}
                eager={Math.abs(index - slideIndex) <= 1} />
            </div>
          ))}
        </div>

        {slides[index] && <button type="button" aria-label="Enlarge product image" onClick={() => zoom.current?.showModal()}
          className="absolute bottom-3 right-3 z-10 rounded-full bg-white px-3 py-2 text-xs">Zoom</button>}

        {count > 1 && <>
        <button
          type="button"
          onClick={() => go(index - 1)}
          disabled={index <= 0}
          aria-label="Previous image"
          className="absolute left-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white/90 text-ink transition-opacity hover:bg-white disabled:cursor-default disabled:bg-white/75 disabled:opacity-50"
        >
          <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => go(index + 1)}
          disabled={index >= count - 1}
          aria-label="Next image"
          className="absolute right-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white/90 text-ink transition-opacity hover:bg-white disabled:cursor-default disabled:bg-white/75 disabled:opacity-50"
        >
          <ChevronRight className="h-[18px] w-[18px]" strokeWidth={1.5} aria-hidden="true" />
        </button>

        </>}

        {count > 1 && (
          <div className="absolute inset-x-0 bottom-4 z-10 flex items-center justify-center gap-1.5">
            {slides.map((src, dotIndex) => (
              <button
                key={`dot-${src}-${dotIndex}`}
                type="button"
                onClick={() => go(dotIndex)}
                aria-label={`Show image ${dotIndex + 1}`}
                aria-current={dotIndex === index}
                className={`h-1.5 cursor-pointer rounded-full transition-all duration-300 ${
                  dotIndex === index ? "w-4 bg-ink" : "w-1.5 bg-ink/30"
                }`}
              />
            ))}
          </div>
        )}
      </div>

      <dialog ref={zoom} className="gallery-zoom" aria-label={name + " enlarged photograph"}>
        <button type="button" onClick={() => zoom.current?.close()} className="sticky left-3 top-3 z-10 bg-white px-4 py-2">Close</button>
        <div className="relative h-[145dvh] w-[155vw]">
          <CatalogPhoto src={slides[index]} alternatives={images} alt={name} sizes="155vw" />
        </div>
      </dialog>
      <p className="sr-only" aria-live="polite">
        Image {index + 1} of {count}
      </p>
    </div>
  );
}
