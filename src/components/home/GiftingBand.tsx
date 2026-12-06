import Image from "next/image";
import Link from "next/link";

/**
 * Full-bleed gifting band — the reference's "Brighten their season." block.
 *
 * Copy sits above the photograph on the paper ground, centred, with a single
 * ruled link; the image then runs edge to edge. Like the hero, the photograph is
 * art-directed: a portrait frame on phones and the landscape band from `sm` up,
 * with the hidden frame given a `sizes` of `1px` so only one is ever fetched.
 */
export default function GiftingBand() {
  return (
    <section className="w-full bg-white" aria-labelledby="gifting-band-title">
      <div className="mx-auto max-w-[720px] px-6 pb-9 pt-14 text-center sm:pb-10 sm:pt-16 lg:pb-12 lg:pt-20">
        <h2
          id="gifting-band-title"
          className="headline-serif text-[29px] leading-[1.1] text-ink sm:text-[36px] lg:text-[44px]"
        >
          Brighten their season.
        </h2>

        <p className="mx-auto mt-4 max-w-[38ch] text-[15px] leading-relaxed text-ink-soft sm:text-base">
          The perfect presents for everyone on your list.
        </p>

        <Link
          href="/category/gifts"
          className="link-rule mt-6 inline-block text-[15px] font-semibold text-ink sm:text-base"
        >
          Shop All Gifts
        </Link>
      </div>

      <div className="relative aspect-[4/5] w-full overflow-hidden bg-canvas sm:aspect-[16/9]">
        <Image
          src="/home/holiday/season-band-mobile.jpg"
          alt="A chocolate flap bag on a stone plinth beside wrapped gifts and winter greenery"
          fill
          sizes="(min-width: 640px) 1px, 100vw"
          className="object-cover object-center sm:hidden"
        />
        <Image
          src="/home/holiday/season-band.jpg"
          alt=""
          fill
          aria-hidden="true"
          sizes="(max-width: 639px) 1px, 100vw"
          className="hidden object-cover object-center sm:block"
        />
      </div>
    </section>
  );
}
