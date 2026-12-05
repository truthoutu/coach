import Image from "next/image";
import Link from "next/link";

interface ShowcaseTile {
  /** Promotional packshot: transparent WebP on a shared 900x1200 canvas. */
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
 * Four promotional images, in merchandising order. Copy lives here rather than
 * in the catalogue: these are editorial assets, so nothing below carries a
 * price, rating, SKU or inventory figure.
 *
 * The fourth tile repeats the Lana packshot (TEMPORARY) until a fourth unique
 * bag photo is supplied — swap the `src`/`alt` pair here and nowhere else.
 */
const SHOWCASE: ShowcaseTile[] = [
  {
    src: "/showcase/coach-lana-shoulder-bag-23-chocolate.webp",
    alt: "Chocolate polished pebble leather slouchy shoulder bag",
    href: "/product/tabby-shoulder-bag-26",
  },
  {
    src: "/showcase/coach-borough-bowling-bag-chocolate.webp",
    alt: "Chocolate leather bowling bag with a rolled top handle",
    href: "/product/soft-tabby-hobo",
  },
  {
    src: "/showcase/coach-chocolate-brown-shoulder-bag.webp",
    alt: "Chocolate leather flap purse with turnlock hardware",
    href: "/product/willow-chain-crossbody",
  },
  {
    src: "/showcase/coach-lana-shoulder-bag-23-chocolate.webp",
    alt: "Chocolate polished pebble leather slouchy shoulder bag",
    href: "/product/tabby-shoulder-bag-26",
  },
];

/**
 * Static editorial "Shop Now" band beneath the hero.
 *
 * Intentionally self-contained: the images are fixed promotional assets served
 * from `public/showcase`, and the destinations are existing product detail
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
 *  - a tile has no plate, border, radius or shadow, and the packshots are keyed
 *    out (transparent WebP), so the ground is the only background and no image
 *    edge is visible
 *  - every asset shares one canvas and one baseline (see
 *    `scripts/preprocess-product-images.mjs`), so the images keep identical
 *    dimensions and `object-contain` + `object-bottom` lines the bags up on a
 *    single baseline without cropping, stretching or per-viewport rescaling
 *  - the space between rows comes from the artwork's own negative space plus the
 *    label's padding, never from a gutter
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
                  src={tile.src}
                  alt={tile.alt}
                  fill
                  priority={index < 2}
                  sizes="(max-width: 1023px) 50vw, 25vw"
                  className="object-contain object-bottom transition-transform duration-700 ease-out group-hover:scale-[1.02]"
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
