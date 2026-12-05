import Link from "next/link";

/**
 * Black Friday promo band — pure black, serif headline, two ruled links and
 * a fine-print exclusion line. Scrolls away with the page (the onyx brand
 * bar above it stays fixed).
 */
export default function AnnouncementBar() {
  return (
    <section className="bg-onyx-deep text-white" aria-label="Black Friday promotion">
      <div className="mx-auto max-w-[1600px] px-4 pb-4 pt-6 text-center sm:pb-5 sm:pt-7">
        <h2 className="headline-serif-bold text-[29px] leading-[1.05] sm:text-[34px]">
          Black Friday Sale
        </h2>

        <p className="mt-3 text-[15px] font-semibold leading-snug sm:text-base">
          20% off select styles. Code: BLACKFRIDAY
        </p>

        <div className="mt-4 flex items-center justify-center gap-10 text-[15px] font-semibold sm:gap-14 sm:text-base">
          <Link href="/category/sale" className="link-rule">
            Shop All
          </Link>
          <Link href="/category/bestsellers" className="link-rule">
            Shop Favourites
          </Link>
        </div>

        <p className="mt-5 text-[9px] font-medium uppercase leading-relaxed tracking-[0.09em] text-white/80 sm:text-[9.5px]">
          Exclusions apply. Valid until 30/11/26, 23:59 GMT.{" "}
          <Link href="/terms" className="underline underline-offset-2 hover:text-white">
            Full T&amp;Cs here
          </Link>
        </p>
      </div>
    </section>
  );
}
