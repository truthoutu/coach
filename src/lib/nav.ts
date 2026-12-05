export interface NavChild {
  label: string;
  href: string;
}
export interface NavGroup {
  title: string;
  href: string;
  children: NavChild[];
}
export interface NavEditorial {
  image: string;
  eyebrow: string;
  title: string;
  href: string;
  cta: string;
}
export interface NavItem {
  label: string;
  href: string;
  highlight?: boolean;
  groups?: NavGroup[];
  children?: NavChild[];
  editorial?: NavEditorial;
}
const RAW_NAV: NavItem[] = [
  {
    label: "New Arrivals",
    href: "/category/new-arrivals",
    groups: [
      {
        title: "Women's New Arrivals",
        href: "/category/women-new-arrivals",
        children: [
          { label: "View All", href: "/category/women-new-arrivals" },
          { label: "Bags", href: "/category/women-new-arrivals-bags" },
          { label: "Small Leather Goods", href: "/category/women-new-arrivals-small-leather-goods" },
          { label: "Ready-to-Wear", href: "/category/women-new-arrivals-ready-to-wear" },
          { label: "Shoes", href: "/category/women-new-arrivals-shoes" },
          { label: "Accessories", href: "/category/women-new-arrivals-accessories" },
        ],
      },
      {
        title: "Men's New Arrivals",
        href: "/category/men-new-arrivals",
        children: [
          { label: "View All", href: "/category/men-new-arrivals" },
          { label: "Bags", href: "/category/men-new-arrivals-bags" },
          { label: "Wallets", href: "/category/men-new-arrivals-wallets" },
          { label: "Ready-to-Wear", href: "/category/men-new-arrivals-ready-to-wear" },
          { label: "Shoes", href: "/category/men-new-arrivals-shoes" },
          { label: "Accessories", href: "/category/men-new-arrivals-accessories" },
        ],
      },
    ],
    editorial: {
      image: "/hero-tabby-street.png",
      eyebrow: "The Tabby Edit",
      title: "Your perfect plus-one.",
      href: "/category/tabby-collection",
      cta: "Shop Tabby",
    },
  },
  {
    label: "Bags",
    href: "/category/bags",
    groups: [
      {
        title: "Women's Bags",
        href: "/category/women-bags",
        children: [
          { label: "View All", href: "/category/women-bags" },
          { label: "Shoulder Bags", href: "/category/women-bags-shoulder-bags" },
          { label: "Crossbody Bags", href: "/category/women-bags-crossbody-bags" },
          { label: "Satchels", href: "/category/women-bags-satchels" },
          { label: "Tote Bags", href: "/category/women-bags-tote-bags" },
          { label: "Clutch Bags", href: "/category/women-bags-clutch-bags" },
          { label: "Backpacks", href: "/category/women-bags-backpacks" },
          { label: "Signature Bags", href: "/category/women-bags-signature-bags" },
        ],
      },
      {
        title: "Men's Bags",
        href: "/category/men-bags",
        children: [
          { label: "View All", href: "/category/men-bags" },
          { label: "Backpacks", href: "/category/men-bags-backpacks" },
          { label: "Totes & Duffles", href: "/category/men-bags-totes-duffles" },
          { label: "Messenger Bags", href: "/category/men-bags-messenger-bags" },
          { label: "Briefcases", href: "/category/men-bags-briefcases" },
        ],
      },
      {
        title: "Iconic Styles",
        href: "/category/bestsellers",
        children: [
          { label: "The Brooklyn Bag", href: "/category/the-brooklyn-bag" },
          { label: "Tabby", href: "/category/tabby-collection" },
          { label: "Barrel Bag", href: "/category/barrel-bag" },
          { label: "Waverly", href: "/category/waverly-bag" },
        ],
      },
    ],
    editorial: {
      image: "/shoulder-bags.png",
      eyebrow: "Bestsellers",
      title: "The bags everyone is carrying.",
      href: "/category/bestsellers",
      cta: "Shop Bestsellers",
    },
  },

  {
    label: "Shoes",
    href: "/category/shoes",
    groups: [
      {
        title: "Women's Shoes",
        href: "/category/women-shoes",
        children: [
          { label: "View All", href: "/category/women-shoes" },
          { label: "Loafers", href: "/category/women-shoes-loafers" },
          { label: "Flats", href: "/category/women-shoes-flats" },
          { label: "Boots", href: "/category/women-shoes-boots" },
          { label: "Heels", href: "/category/women-shoes-heels" },
          { label: "Sandals", href: "/category/women-shoes-sandals" },
          { label: "Trainers", href: "/category/women-shoes-trainers" },
        ],
      },
      {
        title: "Men's Shoes",
        href: "/category/men-shoes",
        children: [
          { label: "View All", href: "/category/men-shoes" },
          { label: "Trainers", href: "/category/men-shoes-trainers" },
          { label: "Casual", href: "/category/men-shoes-casual" },
          { label: "Boots", href: "/category/men-shoes-boots" },
        ],
      },
      {
        title: "Shoe Care & Charms",
        href: "/category/shoes-charms",
        children: [
          { label: "Shoe Charms", href: "/category/shoes-charms" },
          { label: "Product Care", href: "/category/accessories-product-care" },
        ],
      },
    ],
    editorial: {
      image: "/shoulder-bags.png",
      eyebrow: "New Season",
      title: "Shoes made for the city.",
      href: "/category/shoes",
      cta: "Shop Shoes",
    },
  },

  {
    label: "Accessories",
    href: "/category/accessories",
    groups: [
      {
        title: "Small Leather Goods",
        href: "/category/wallets",
        children: [
          { label: "View All", href: "/category/wallets" },
          { label: "Wallets", href: "/category/wallets" },
          { label: "Card Cases", href: "/category/wallets-card-cases" },
          { label: "Wristlets", href: "/category/wallets-wristlets" },
          { label: "Crossbody Wallets", href: "/category/wallets-crossbody-wallets" },
        ],
      },
      {
        title: "Accessories & Jewellery",
        href: "/category/accessories",
        children: [
          { label: "Jewellery", href: "/category/accessories-jewellery" },
          { label: "Belts", href: "/category/accessories-belts" },
          { label: "Hats, Scarves & Gloves", href: "/category/accessories-hats-scarves-gloves" },
          { label: "Bag Charms & Key Rings", href: "/category/accessories-bag-charms" },
          { label: "Sunglasses", href: "/category/accessories-sunglasses" },
          { label: "Bag Straps", href: "/category/accessories-bag-straps" },
        ],
      },
      {
        title: "For Him",
        href: "/category/men-wallets",
        children: [
          { label: "Wallets & Card Cases", href: "/category/men-wallets" },
          { label: "Belts", href: "/category/men-accessories-belts" },
          { label: "Tech & Travel", href: "/category/men-accessories-tech-travel" },
        ],
      },
    ],
    editorial: {
      image: "/shoulder-bags.png",
      eyebrow: "Small Leather Goods",
      title: "The finishing touches.",
      href: "/category/wallets",
      cta: "Shop Wallets",
    },
  },

  {
    label: "Women",
    href: "/category/women",
    groups: [
      {
        title: "Shop",
        href: "/category/women",
        children: [
          { label: "View All", href: "/category/women" },
          { label: "New Arrivals", href: "/category/women-new-arrivals" },
          { label: "Bestsellers", href: "/category/women-bestsellers" },
        ],
      },
      {
        title: "Bags",
        href: "/category/women-bags",
        children: [
          { label: "View All", href: "/category/women-bags" },
          { label: "Shoulder Bags", href: "/category/women-bags-shoulder-bags" },
          { label: "Crossbody Bags", href: "/category/women-bags-crossbody-bags" },
          { label: "Tote Bags", href: "/category/women-bags-tote-bags" },
          { label: "Satchels", href: "/category/women-bags-satchels" },
        ],
      },
      {
        title: "Small Leather Goods",
        href: "/category/women-leather-goods",
        children: [
          { label: "View All", href: "/category/women-leather-goods" },
          { label: "Wallets", href: "/category/women-leather-goods-wallets" },
          { label: "Card Cases", href: "/category/women-leather-goods-card-cases" },
          { label: "Wristlets", href: "/category/women-leather-goods-wristlets" },
        ],
      },
      {
        title: "Ready-to-Wear",
        href: "/category/women-ready-to-wear",
        children: [
          { label: "View All", href: "/category/women-ready-to-wear" },
          { label: "Coats & Jackets", href: "/category/women-ready-to-wear-coats-jackets" },
          { label: "Jumpers & Hoodies", href: "/category/women-ready-to-wear-jumpers" },
          { label: "Dresses", href: "/category/women-ready-to-wear-dresses" },
        ],
      },
      {
        title: "Shoes & Accessories",
        href: "/category/women-shoes",
        children: [
          { label: "Shoes", href: "/category/women-shoes" },
          { label: "Accessories & Jewellery", href: "/category/women-accessories" },
          { label: "Gifts for Her", href: "/category/gifts-for-her" },
        ],
      },
    ],
    editorial: {
      image: "/hero-tabby-street.png",
      eyebrow: "Women",
      title: "Modern luxury, made to move.",
      href: "/category/women",
      cta: "Shop Women",
    },
  },

  {
    label: "Men",
    href: "/category/men",
    groups: [
      {
        title: "Shop",
        href: "/category/men",
        children: [
          { label: "View All", href: "/category/men" },
          { label: "New Arrivals", href: "/category/men-new-arrivals" },
        ],
      },
      {
        title: "Bags",
        href: "/category/men-bags",
        children: [
          { label: "View All", href: "/category/men-bags" },
          { label: "Backpacks", href: "/category/men-bags-backpacks" },
          { label: "Totes & Duffles", href: "/category/men-bags-totes-duffles" },
          { label: "Messenger Bags", href: "/category/men-bags-messenger-bags" },
          { label: "Briefcases", href: "/category/men-bags-briefcases" },
        ],
      },
      {
        title: "Wallets & Card Cases",
        href: "/category/men-wallets",
        children: [
          { label: "View All", href: "/category/men-wallets" },
          { label: "Wallets", href: "/category/men-wallets-wallets" },
          { label: "Card Cases", href: "/category/men-wallets-card-cases" },
        ],
      },
      {
        title: "Ready-to-Wear",
        href: "/category/men-ready-to-wear",
        children: [
          { label: "View All", href: "/category/men-ready-to-wear" },
          { label: "Coats & Jackets", href: "/category/men-ready-to-wear-coats-jackets" },
          { label: "Tops & Bottoms", href: "/category/men-ready-to-wear-tops-bottoms" },
        ],
      },
      {
        title: "Shoes & Accessories",
        href: "/category/men-shoes",
        children: [
          { label: "Shoes", href: "/category/men-shoes" },
          { label: "Accessories", href: "/category/men-accessories" },
          { label: "Gifts for Him", href: "/category/gifts-for-him" },
        ],
      },
    ],
    editorial: {
      image: "/shoulder-bags.png",
      eyebrow: "Men",
      title: "Designed for the everyday.",
      href: "/category/men",
      cta: "Shop Men",
    },
  },
  {
    label: "Sale",
    href: "/category/sale",
    groups: [
      {
        title: "Sale",
        href: "/category/sale",
        children: [
          { label: "Shop All", href: "/category/sale" },
          { label: "Bestsellers", href: "/category/sale-bestsellers" },
          { label: "Last Chance", href: "/category/sale-last-chance" },
        ],
      },
      {
        title: "Women's Sale",
        href: "/category/women-sale",
        children: [
          { label: "View All", href: "/category/women-sale" },
          { label: "Bags", href: "/category/women-sale-bags" },
          { label: "Wallets", href: "/category/women-sale-wallets" },
          { label: "Shoes", href: "/category/women-sale-shoes" },
        ],
      },
      {
        title: "Men's Sale",
        href: "/category/men-sale",
        children: [
          { label: "View All", href: "/category/men-sale" },
          { label: "Bags", href: "/category/men-sale-bags" },
          { label: "Wallets", href: "/category/men-sale-wallets" },
          { label: "Shoes", href: "/category/men-sale-shoes" },
        ],
      },
    ],
    editorial: {
      image: "/shoulder-bags.png",
      eyebrow: "Limited Time",
      title: "20% off select styles.",
      href: "/category/sale",
      cta: "Shop Sale",
    },
  },
  {
    label: "Gifts",
    href: "/category/gifts",
    groups: [
      {
        title: "Gifts",
        href: "/category/gifts",
        children: [
          { label: "View All", href: "/category/gifts" },
          { label: "Gift Guide", href: "/category/gifts-gift-guide" },
          { label: "For Her", href: "/category/gifts-for-her" },
          { label: "For Him", href: "/category/gifts-for-him" },
        ],
      },
      {
        title: "By Price",
        href: "/category/gifts",
        children: [
          { label: "Under €200", href: "/category/gifts-under-200" },
          { label: "Under €400", href: "/category/gifts-under-400" },
          { label: "Luxury Gifts", href: "/category/gifts-luxury" },
        ],
      },
      {
        title: "Stocking Fillers",
        href: "/category/gifts-stocking-fillers",
        children: [
          { label: "Bag Charms", href: "/category/accessories-bag-charms" },
          { label: "Small Leather Goods", href: "/category/wallets" },
          { label: "Jewellery", href: "/category/accessories-jewellery" },
        ],
      },
    ],
    editorial: {
      image: "/hero-tabby-street.png",
      eyebrow: "Gifting",
      title: "Brighten their season.",
      href: "/category/gifts",
      cta: "Shop All Gifts",
    },
  },


  {
    label: "Coach World",
    href: "/category/coach-world",
    groups: [
      {
        title: "Stories",
        href: "/category/coach-world",
        children: [
          { label: "Live Your Story", href: "/category/coach-world-live-your-story" },
          { label: "Explore Your Story", href: "/category/coach-world-explore-your-story" },
          { label: "Revive Your Courage", href: "/category/coach-world-revive-your-courage" },
          { label: "On Your Own Time", href: "/category/coach-world-on-your-own-time" },
        ],
      },
      {
        title: "Discover",
        href: "/category/coach-world",
        children: [
          { label: "Fall 2025 Runway", href: "/category/coach-world-runway" },
          { label: "&Coach", href: "/category/coach-world-and-coach" },
          { label: "The Coach Originals", href: "/category/coach-originals" },
        ],
      },
      {
        title: "Craft",
        href: "/category/coach-world-craft",
        children: [
          { label: "Lifetime Leather Care", href: "/category/coach-world-leather-care" },
          { label: "Product Care", href: "/category/accessories-product-care" },
          { label: "Repairs", href: "/category/coach-world-repairs" },
        ],
      },
    ],
    editorial: {
      image: "/shoulder-bags.png",
      eyebrow: "Coach World",
      title: "New York Modern Luxury. Est. 1941.",
      href: "/category/coach-world",
      cta: "Explore Coach World",
    },
  },
  {
    label: "Outlet",
    href: "/category/outlet",
    groups: [
      {
        title: "Outlet",
        href: "/category/outlet",
        children: [
          { label: "Shop All", href: "/category/outlet" },
          { label: "Bestsellers", href: "/category/outlet-bestsellers" },
          { label: "New In", href: "/category/outlet-new" },
          { label: "Last Chance", href: "/category/outlet-last-chance" },
        ],
      },
      {
        title: "Women's",
        href: "/category/outlet-womens",
        children: [
          { label: "View All", href: "/category/outlet-womens" },
          { label: "Bags", href: "/category/outlet-womens-bags" },
          { label: "Wallets", href: "/category/outlet-womens-wallets" },
          { label: "Shoes", href: "/category/outlet-womens-shoes" },
        ],
      },
      {
        title: "Men's",
        href: "/category/outlet-mens",
        children: [
          { label: "View All", href: "/category/outlet-mens" },
          { label: "Bags", href: "/category/outlet-mens-bags" },
          { label: "Wallets", href: "/category/outlet-mens-wallets" },
          { label: "Shoes", href: "/category/outlet-mens-shoes" },
        ],
      },
    ],
    editorial: {
      image: "/shoulder-bags.png",
      eyebrow: "Outlet",
      title: "Iconic pieces, exceptional value.",
      href: "/category/outlet",
      cta: "Shop Outlet",
    },
  },
];

/** Flatten grouped subcategories into a single `children` list for the
 *  components (DesktopNav, MobileMenu, SearchOverlay) that consume it. */
function withChildren(item: NavItem): NavItem {
  const source =
    item.groups && item.groups.length > 0
      ? item.groups.flatMap((group) => group.children)
      : item.children;
  const seen = new Set<string>();
  const children = source
    ? source.filter((child) => {
        const key = `${child.href}|${child.label}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
    : undefined;
  return { ...item, children };
}

export const NAV_ITEMS: NavItem[] = RAW_NAV.map(withChildren);

export const LOCALES = [
  { code: "PT", label: "Portugal (EUR €)", flag: "🇵🇹" },
  { code: "FR", label: "France (EUR €)", flag: "🇫🇷" },
  { code: "DE", label: "Germany (EUR €)", flag: "🇩🇪" },
  { code: "ES", label: "Spain (EUR €)", flag: "🇪🇸" },
  { code: "IT", label: "Italy (EUR €)", flag: "🇮🇹" },
  { code: "GB", label: "United Kingdom (GBP £)", flag: "🇬🇧" },
  { code: "US", label: "United States (USD $)", flag: "🇺🇸" },
];

export const DEFAULT_LOCALE = "PT";



export const SOCIAL_LINKS = [
  { label: "Instagram", href: "https://www.instagram.com/coach/" },
  { label: "Facebook", href: "https://www.facebook.com/coach/" },
  { label: "TikTok", href: "https://www.tiktok.com/@coach" },
  { label: "YouTube", href: "https://www.youtube.com/@coach" },
];

export const WISHLIST_EVENT = "coach1:wishlist-updated";

const WISHLIST_KEY = "coach1:wishlist";

export function getWishlist(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(WISHLIST_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : [];
  } catch {
    return [];
  }
}

export function isWishlisted(id: string): boolean {
  return getWishlist().includes(id);
}

export function toggleWishlist(id: string): boolean {
  if (typeof window === "undefined") return false;
  const current = getWishlist();
  const next = current.includes(id)
    ? current.filter((value) => value !== id)
    : [...current, id];
  try {
    window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — selection simply won't persist */
  }
  window.dispatchEvent(
    new CustomEvent(WISHLIST_EVENT, {
      detail: { id, wishlisted: next.includes(id) },
    })
  );
  return next.includes(id);
}

export function wishlistCount(): number {
  return getWishlist().length;
}

/** Quick category links surfaced inside the search overlay. */
export const SEARCH_QUICK_LINKS: { label: string; href: string }[] = [
  { label: "New Arrivals", href: "/category/new-arrivals" },
  { label: "The Tabby Edit", href: "/category/tabby-collection" },
  { label: "Shoulder Bags", href: "/category/women-bags" },
  { label: "Shoes", href: "/category/shoes" },
  { label: "Gifts", href: "/category/gifts" },
  { label: "Sale", href: "/category/sale" },
];

