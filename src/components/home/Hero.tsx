import Image from "next/image";
import Link from "next/link";

export default function Hero() {
  return <section aria-label="Holiday campaign" className="home-hero">
    <div className="home-hero__image">
      <Image src="/hero-season-ahead.jpg" alt="Coach holiday campaign" fill priority sizes="(max-width: 520px) 100vw, 500px" className="object-cover object-center" />
      <div className="home-hero__shade" />
      <div className="home-hero__copy">
        <h1>Gift our greatest.</h1>
        <p>Presents they’ll love, all in one place.</p>
        <div className="home-hero__links"><Link href="/category/women-bags-shoulder-bags">Shop Bags</Link><Link href="/category/gifts">Shop Gifts</Link></div>
      </div>
    </div>
  </section>;
}
