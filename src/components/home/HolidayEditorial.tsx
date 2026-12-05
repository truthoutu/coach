import Image from "next/image";
import Link from "next/link";

const TILES = [
  { label: "Shop Women's", href: "/category/women", image: "/hero-tabby-street.png", alt: "Women's Coach bags" },
  { label: "Shop New Arrivals", href: "/category/new-arrivals", image: "/shoulder-bags.png", alt: "Coach new arrivals" },
  { label: "Shop Wallets & Wristlets", href: "/category/wallets", image: "/hero-tabby-street.png", alt: "Coach wallets and wristlets" },
  { label: "Shop Shoes", href: "/category/shoes", image: "/shoulder-bags.png", alt: "Coach shoes" },
  { label: "Shop Shoulder Bags", href: "/category/women-bags-shoulder-bags", image: "/hero-tabby-street.png", alt: "Coach shoulder bags" },
  { label: "Shop Men's", href: "/category/men", image: "/hero-tabby-street.png", alt: "Men's Coach bags" },
  { label: "Shop Gifts", href: "/category/gifts", image: "/shoulder-bags.png", alt: "Coach gifts" },
];

function EditorialTile({ tile, wide = false }: { tile: (typeof TILES)[number]; wide?: boolean }) {
  return <Link href={tile.href} className={`home-tile group ${wide ? "home-tile--wide" : ""}`}>
    <Image src={tile.image} alt={tile.alt} fill sizes={wide ? "(max-width: 520px) 100vw, 500px" : "(max-width: 520px) 50vw, 250px"} className="object-cover object-center" />
    <span>{tile.label}</span>
  </Link>;
}

export default function HolidayEditorial() {
  return <section aria-labelledby="cross-off-list" className="home-editorial">
      <h2 id="cross-off-list">CROSS OFF YOUR LIST</h2>
      <div className="home-tile-grid">
        {TILES.slice(0, 4).map((tile) => <EditorialTile key={tile.label} tile={tile} />)}
        <EditorialTile tile={TILES[4]} wide />
        <EditorialTile tile={TILES[5]} />
        <EditorialTile tile={TILES[6]} />
      </div>
    </section>;
}
