import Image from "next/image";
import { imageDeliveryUrl } from "@/lib/image-delivery";
import Link from "next/link";

interface ShowcaseTile {
  /** Photographic crop on a shared 900x1200 (3:4) canvas. */
  src: string;
  /** Describes the bag for assistive tech. Never rendered on screen. */
  alt: string;
  /**
   * Existing product detail page this promotion resolves to. Written as a
   * slug so the same static link works against the demo catalogue and the
   * database (`/product/[id]` resolves either). No promotional asset is
   * attached to a catalogue row, and no row is invented to receive the link.
   */
  href: string;
}

/**
 * Four promotional stills, in merchandising order, each one a distinct bag.
 *
 * Copy lives here rather than in the catalogue: these are editorial assets, so
 * nothing below carries a price, rating, SKU or inventory figure. Every file is
 * a 900x1200 crop from `scripts/derive-holiday-images.mjs`, so the 3:4 tile is
 * filled exactly and the four read as one merchandised row.
 *
 * Destinations are existing product detail pages, written as slugs so the same
 * static link resolves against the demo catalogue and the database.
 */
const SHOWCASE: ShowcaseTile[] = [
  {
    src: "/home/holiday/tile-new-arrivals.jpg",
    alt: "Cognac leather hobo bag resting on a concrete plinth",
    href: "/product/tabby-shoulder-bag-26",
  },
  {
    src: "/home/holiday/packshot-bowling.jpg",
    alt: "Chocolate leather bowling bag on a cream podium",
    href: "/product/soft-tabby-hobo",
  },
  {
    src: "/home/holiday/tile-wallets.jpg",
    alt: "Cognac leather top-handle bag on a marble ledge",
    href: "/product/willow-chain-crossbody",
  },
  {
    src: "/home/holiday/tile-shoes.jpg",
    alt: "Pair of chocolate leather loafers on a stone step",
    href: "/product/tabby-shoulder-bag-26",
  },
];

/**
 * Static editorial "Shop Now" band beneath the hero.
 *
 * Intentionally self-contained: the images are fixed promotional assets served
 * from `public/home/holiday`, and the destinations are existing product detail
 * pages. It does
 * not read `/api/products`, the database or any product record, has no client
 * state, and renders as a server component so the page still prerenders. Each
 * tile shows the photograph and a "Shop Now" link — no name, price, rating,
 * description or wishlist control.
 *
 * Composition rules — see `.sheet` and `.image-tile` in `globals.css`:
 *  - the band paints `--color-shop` (#efefef) edge to edge, the same ground as
 *    the hero's pagination strip and the category band, so the homepage reads as
 *    one continuous sheet instead of a stack of framed panels
 *  - two columns on mobile, four from `lg`, always with `gap-0`: the tiles butt
 *    straight against each other, so there is no gutter in which a boundary
 *    between two images could appear
 *  - a tile has no plate, border, radius or shadow, so no card edge is visible
 *  - every asset is the same 3:4 crop as the tile, so `object-cover` fills it
 *    exactly — no letterboxing, cropping, stretching or per-viewport rescaling
 *  - the space between rows comes from the label's padding, never from a gutter
 */
export default function HomeProductShowcase() {
  return (
    <section className="sheet" aria-label="Shop the collection">
      <ul className="grid grid-cols-2 gap-0 lg:grid-cols-4">
        {SHOWCASE.map((tile, index) => (
          <li key={`${tile.href}-${index}`} className="image-tile">
            <Link href={tile.href} className="group block h-full">
              <span className="relative block aspect-[3/4] w-full overflow-hidden">
                <Image
                  src={imageDeliveryUrl(tile.src, { width: 1200 })}
                  alt={tile.alt}
                  fill
                  priority={index < 2}
                  sizes="(max-width: 1023px) 50vw, 25vw"
                  className="object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.02]"
                />
              </span>
              <span className="flex items-center justify-center pt-4 pb-12 sm:pt-5 sm:pb-16">
                <span className="link-rule text-[18px] leading-none text-ink">
                  Shop Now
                </span>
                <span className="sr-only"> — {tile.alt}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
