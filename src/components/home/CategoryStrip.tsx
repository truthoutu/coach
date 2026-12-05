import React from "react";
import Link from "next/link";
import Image from "next/image";

const CATEGORIES = [
  {
    label: "New Arrivals",
    href: "/category/new-arrivals",
    image:
      "https://images.unsplash.com/photo-1524498250077-390f9e378fc0?q=80&w=1200&auto=format&fit=crop",
  },
  {
    label: "Shoulder Bags",
    href: "/category/women-bags-shoulder-bags",
    image: "/shoulder-bags.png",
  },
  {
    label: "Wallets & Wristlets",
    href: "/category/wallets",
    image:
      "https://images.unsplash.com/photo-1627123424574-724758594e93?q=80&w=1200&auto=format&fit=crop",
  },
  {
    label: "Women's",
    href: "/category/women",
    image: "/hero-tabby-street.png",
  },
];

/**
 * "SHOP BY CATEGORY" — a full-bleed, borderless tile band on the shared sheet.
 *
 * Same rules as the product band above it: edge-to-edge grid with no gutter, no
 * plate, no border and no shadow, so each photograph butts straight against its
 * neighbour and the section reads as one continuous surface. Labels sit on the
 * ground itself, never on a white plate.
 */
export default function CategoryStrip() {
  return (
    <section className="sheet" aria-label="Shop by category">
      <h2 className="py-9 text-center text-[11px] font-medium uppercase tracking-[0.14em] text-ink sm:py-10 sm:text-[12px]">
        Shop by Category
      </h2>

      <ul className="grid grid-cols-2 gap-0 lg:grid-cols-4">
        {CATEGORIES.map((category) => (
          <li key={category.label} className="image-tile">
            <Link href={category.href} className="group block">
              <span className="relative block aspect-[3/4] w-full overflow-hidden bg-shop">
                <Image
                  src={category.image}
                  alt={category.label}
                  fill
                  sizes="(max-width: 1023px) 50vw, 25vw"
                  className="object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.02]"
                />
              </span>
              <span className="block py-4 text-center text-[12.5px] font-medium text-ink sm:py-5 sm:text-[14.5px]">
                {category.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
