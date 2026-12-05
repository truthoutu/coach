import Image from "next/image";
import Link from "next/link";

interface CampaignBannerProps {
  imageSrc?: string;
  title?: string;
  copy?: string;
  ctaText?: string;
  ctaHref?: string;
}

/**
 * Full-bleed campaign banner — copy anchored top-left over the photograph,
 * mirroring the gifting spot on the reference storefront. A soft top scrim
 * keeps the white type legible without flattening the image.
 */
export default function CampaignBanner({
  imageSrc = "https://images.unsplash.com/photo-1611010344444-5f9e4d86a6e1?q=80&w=2000&auto=format&fit=crop",
  title = "Brighten their season.",
  copy = "The perfect presents for everyone on your list.",
  ctaText = "Shop All Gifts",
  ctaHref = "/category/gifts",
}: CampaignBannerProps) {
  return (
    <section className="relative w-full overflow-hidden bg-shop" aria-label={title}>
      <div className="relative h-[70vh] min-h-[420px] w-full sm:h-[78vh] lg:h-[80vh] lg:min-h-[520px]">
        <Image
          src={imageSrc}
          alt={title}
          fill
          sizes="100vw"
          className="object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/10 to-transparent" />

        <div className="absolute inset-x-0 top-0 px-5 pt-7 text-white sm:px-8 sm:pt-10 lg:px-10">
          <h2 className="headline-serif text-[30px] leading-[1.1] sm:text-[36px] lg:text-[42px]">
            {title}
          </h2>
          <p className="mt-2.5 max-w-sm text-[14.5px] leading-snug sm:text-[15.5px]">
            {copy}
          </p>
          <Link
            href={ctaHref}
            className="link-rule mt-3 inline-block text-[14.5px] font-medium sm:text-[15.5px]"
          >
            {ctaText}
          </Link>
        </div>
      </div>
    </section>
  );
}
