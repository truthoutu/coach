"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The clone's outlet landing page — where the outlet brand tab points. */
const OUTLET_HREF = "/category/outlet";

/** Shared tab geometry: 49px plank, type and padding scale with the viewport. */
const TAB_CLASS =
  "brand-tab px-2.5 text-[12px] min-[420px]:text-[13px] sm:px-5 sm:text-[16px] md:text-[21px] lg:px-7 " +
  "focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-[-4px] focus-visible:outline-current";

/**
 * COACH / COACH OUTLET switcher, built to the reference design:
 *
 *  - the **active** brand is a white 49px plank with rounded top corners whose
 *    bottom corners invert outward into the charcoal bar (see `.brand-tab` in
 *    `globals.css`), so it reads as part of the chrome, not a floating button
 *  - the **inactive** brand is transparent with a white logotype; hovering
 *    dims it rather than repainting it
 *  - both planks sit on the bar's baseline (`items-end`), so their bottom edge
 *    lands exactly on the bottom of the chrome and the fillets read as the tab
 *    flowing into the promo band underneath
 *  - the horizontal padding of each plank *is* the gap between the logotypes,
 *    keeping the two words grouped as one lockup
 *
 * The active tab is derived from the route, so switching brands is a real
 * navigation (and the highlight survives a reload or a deep link).
 */
export default function BrandSwitcher({ className = "" }: { className?: string }) {
  const pathname = usePathname() ?? "/";
  const isOutlet = pathname.startsWith(OUTLET_HREF);

  return (
    <nav aria-label="Shop by brand" className={`flex h-full items-end ${className}`}>
      <Link
        href="/"
        data-active={!isOutlet}
        aria-current={!isOutlet ? "page" : undefined}
        className={TAB_CLASS}
      >
        <span className="brand-tab-mark">
          <span className="font-bold tracking-[0.12em]">Coach</span>
        </span>
      </Link>

      <Link
        href={OUTLET_HREF}
        data-active={isOutlet}
        aria-current={isOutlet ? "page" : undefined}
        className={TAB_CLASS}
      >
        <span className="brand-tab-mark gap-[0.5em]">
          <span className="font-bold tracking-[0.12em]">Coach</span>
          <span className="font-normal tracking-[0.2em]">Outlet</span>
        </span>
      </Link>
    </nav>
  );
}
