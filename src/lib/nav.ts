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
  megaMenuImage?: string;
}
const RAW_NAV: NavItem[] = [
  {
    label: "NEW",
    href: "/category/new-arrivals",
    children: [
      { label: "Women's New Arrivals", href: "/category/women-new-arrivals" },
      { label: "Men's New Arrivals", href: "/category/men-new-arrivals" },
      { label: "Tabby Collection", href: "/category/tabby-collection" },
      { label: "On Trend. Denim", href: "/category/denim" },
      { label: "Season Edit", href: "/category/season-edit" },
      { label: "Gifts", href: "/category/gifts" },
    ],
    megaMenuImage: "https://images.unsplash.com/photo-1584670747926-e65f0f3fc6c5?w=800&q=80",
  },
  {
    label: "WOMEN",
    href: "/category/women",
    children: [
      { label: "View All", href: "/category/women" },
      { label: "Bags", href: "/category/women-bags" },
      { label: "Small Leather Goods", href: "/category/women-leather-goods" },
      { label: "Accessories & Jewellery", href: "/category/women-accessories" },
      { label: "Ready-To-Wear", href: "/category/women-ready-to-wear" },
      { label: "Shoes", href: "/category/women-shoes" },
      { label: "Gifts For Her", href: "/category/gifts" },
    ],
    megaMenuImage: "https://images.unsplash.com/photo-1566150905458-1bf1fc113f0d?w=800&q=80",
  },
  {
    label: "MEN",
    href: "/category/men",
    children: [
      { label: "View All", href: "/category/men" },
      { label: "Bags", href: "/category/men-bags" },
      { label: "Wallets & Card Cases", href: "/category/men-wallets" },
      { label: "Ready-To-Wear", href: "/category/men-ready-to-wear" },
      { label: "Shoes", href: "/category/men-shoes" },
      { label: "Accessories", href: "/category/men-accessories" },
      { label: "Edits", href: "/category/men-edits" },
      { label: "Gifts For Him", href: "/category/gifts" },
    ],
    megaMenuImage: "https://images.unsplash.com/photo-1624222247344-550fb60583b8?w=800&q=80",
  },
  {
    label: "GET INSPIRED",
    href: "/category/season-edit",
    children: [
      { label: "The Brooklyn Bag", href: "/category/brooklyn-bag" },
      { label: "Tabby Your Way", href: "/category/tabby-collection" },
      { label: "Elevated Essentials", href: "/category/essentials" },
      { label: "Weekend In The City", href: "/category/weekend" },
      { label: "Edits & Collections", href: "/category/edits" },
    ],
    megaMenuImage: "https://images.unsplash.com/photo-1515955656352-a1fa3ffcd111?w=800&q=80",
  },
  {
    label: "GIFTS",
    href: "/category/gifts",
    children: [
      { label: "View All", href: "/category/gifts" },
      { label: "Gift Guide", href: "/category/gift-guide" },
      { label: "For Her", href: "/category/gifts-her" },
      { label: "For Him", href: "/category/gifts-him" },
    ],
    megaMenuImage: "https://images.unsplash.com/photo-1549465220-1a8b9238cd48?w=800&q=80",
  },
  {
    label: "COACH WORLD",
    href: "/category/coach-world",
    children: [
      { label: "Live Your Story", href: "/coach-world/live-your-story" },
      { label: "Explore Your Story", href: "/coach-world/explore" },
      { label: "Revive Your Courage", href: "/coach-world/revive" },
      { label: "On Your Own Time", href: "/coach-world/own-time" },
      { label: "@Coach", href: "/coach-world/social" },
    ],
    megaMenuImage: "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=800&q=80",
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

