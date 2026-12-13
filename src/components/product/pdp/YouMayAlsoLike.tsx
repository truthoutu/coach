import CatalogPhoto from "../CatalogPhoto";
import Link from "next/link";

export interface RecommendedProduct {
  id: string;
  slug?: string;
  name: string;
  priceLabel: string;
  image: string;
  compareAtPriceLabel?: string | null;
}

/**
 * "You May Also Like" rail.
 *
 * One continuous light-grey sheet, a large bold heading and a native
 * scroll-snap track: no card backgrounds, borders, radii or shadows, so the
 * photographs sit straight on the ground. The track keeps the first card inset
 * by the page gutter and lets the next one run past the right edge — that
 * sliver is what tells the customer the row scrolls.
 *
 * Native overflow scrolling gives touch, trackpad and shift-wheel swiping with
 * no JavaScript, and `snap-start` keeps items aligned once they settle.
 */
export default function YouMayAlsoLike({
  products, title = "You May Also Like",
}: {
  products: RecommendedProduct[];
  title?: string;
}) {
  if (products.length === 0) return null;

  return (
    <section className="sheet py-12 lg:py-16" aria-label={title} data-pdp-ymal="">
      <div className="flex items-end justify-between gap-4 px-4 sm:px-7 lg:px-10">
        <h2
          className="text-[25px] font-bold leading-[1.1] tracking-[-0.01em] text-ink sm:text-[30px]"
        >
          {title}
        </h2>
        {title === "You May Also Like" && <Link
          href="/category/new-arrivals"
          className="link-underline hidden shrink-0 pb-1 text-[11px] font-medium uppercase tracking-[0.12em] text-ink sm:inline-block"
        >
          View All
        </Link>}
      </div>

      <div
        role="region"
        aria-label={title + " products"}
        tabIndex={0}
        className="hide-scrollbar mt-6 flex snap-x snap-mandatory scroll-pl-4 gap-3 overflow-x-auto px-4 pb-2 sm:gap-4 sm:scroll-pl-7 sm:px-7 lg:scroll-pl-10 lg:px-10"
      >
        {products.map((product) => (
          <article
            key={product.id}
            className="w-[62vw] max-w-[260px] shrink-0 snap-start sm:w-[37vw] lg:w-[22.4%]"
          >
            <Link href={product.slug ? `/bag/${product.slug}` : `/product/${product.id}`} className="group block">
              <div className="relative aspect-[3/4] w-full overflow-hidden">
                  <CatalogPhoto
                    src={product.image}
                    alt={product.name}
                    sizes="(max-width: 640px) 62vw, (max-width: 1024px) 37vw, 22vw"
                  />
              </div>
              <p className="mt-3 text-base font-bold leading-snug text-ink">
                {product.name}
              </p>
              {title === "You May Also Like" && <p className="mt-1 flex items-baseline gap-2 text-[12.5px] text-ink">
                {product.priceLabel}
                {product.compareAtPriceLabel && (
                  <span className="text-[11.5px] text-muted line-through">
                    {product.compareAtPriceLabel}
                  </span>
                )}
              </p>}
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
