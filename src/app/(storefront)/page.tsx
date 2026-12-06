import AnnouncementBar from "@/components/layout/AnnouncementBar";
import Hero from "@/components/home/Hero";
import HomeProductShowcase from "@/components/home/HomeProductShowcase";
import GiftingBand from "@/components/home/GiftingBand";
import CategoryStrip from "@/components/home/CategoryStrip";

/**
 * Homepage — composed top to bottom to match the reference storefront:
 *
 *   1. Black Friday band        ("20% off select styles. Code: BLACKFRIDAY")
 *   2. Campaign hero            ("You deserve the best." + Shop All/Favourites)
 *   3. Four "Shop Now" stills   (2-up on phones, 4-up from lg)
 *   4. Gifting band             ("Brighten their season." + Shop All Gifts)
 *   5. Shop by Category         (New Arrivals / Shoulder Bags / Wallets &
 *                                Wristlets / Women's)
 *   6. Footer                   (carries the sign-up form)
 *
 * The newsletter lives in the footer only. It used to render twice — once from
 * `NewsletterBand` and once from `Footer` — which duplicated the consent copy and
 * the submit control, so the band is no longer mounted here.
 *
 * Every photograph on this page is served from `public/home/holiday`, derived by
 * `scripts/derive-holiday-images.mjs`. There are no remote image URLs left, so
 * the page no longer depends on a third-party host to render.
 */
export default function Home() {
  return (
    <>
      <AnnouncementBar />
      <Hero />
      <HomeProductShowcase />
      <GiftingBand />
      <CategoryStrip />
    </>
  );
}

