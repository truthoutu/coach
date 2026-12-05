import { serializeProduct, type SerializedProduct } from "./serializers";
import type { ColourwaySeed } from "./product-variants";

/**
 * Local demo catalog used ONLY when no DATABASE_URL is configured (e.g. a
 * preview / fresh checkout). Its rows mirror a Prisma `Product` closely enough
 * that existing server components — which call `product.price.toNumber()` —
 * work unchanged. Nothing here touches the database path.
 */

/** Minimal Decimal-like wrapper so demo rows satisfy `.toNumber()` callers. */
export interface DemoPrice {
  toNumber(): number;
}
const dec = (n: number): DemoPrice => ({ toNumber: () => n });

export interface DemoProductRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  price: DemoPrice;
  compareAtPrice: DemoPrice | null;
  currency: string;
  category: string;
  subcategory: string | null;
  gender: string;
  collection: string | null;
  images: string[];
  sku: string | null;
  inventory: number;
  isNew: boolean;
  isFeatured: boolean;
  status: string;
  createdAt: Date;
  /**
   * Per-colour photography, SKUs, prices and stock. Absent on most demo rows —
   * `resolveColourways` then derives a single colourway from the row itself.
   */
  colourways?: ColourwaySeed[];
}

/**
 * Demo imagery. Every ID was visually checked: clean leather goods and
 * footwear with no competitor branding or unrelated subject matter.
 */
const IMG = {
  shoulder:
    "https://images.unsplash.com/photo-1559563458-527698bf5295?q=80&w=1200&auto=format&fit=crop",
  hobo:
    "https://images.unsplash.com/photo-1524498250077-390f9e378fc0?q=80&w=1200&auto=format&fit=crop",
  chain:
    "https://images.unsplash.com/photo-1566150905458-1bf1fc113f0d?q=80&w=1200&auto=format&fit=crop",
  tote:
    "https://images.unsplash.com/photo-1564422170194-896b89110ef8?q=80&w=1200&auto=format&fit=crop",
  backpack:
    "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?q=80&w=1200&auto=format&fit=crop",
  modelBackpack:
    "https://images.unsplash.com/photo-1611010344444-5f9e4d86a6e1?q=80&w=1200&auto=format&fit=crop",
  boot:
    "https://images.unsplash.com/photo-1608256246200-53e635b5b65f?q=80&w=1200&auto=format&fit=crop",
  derby:
    "https://images.unsplash.com/photo-1560343090-f0409e92791a?q=80&w=1200&auto=format&fit=crop",
  wallet:
    "https://images.unsplash.com/photo-1627123424574-724758594e93?q=80&w=1200&auto=format&fit=crop",
  // Studio shots already shipped for the homepage showcase, reused as chocolate
  // colourway photography so a colourway always has a real photograph of
  // *that* colour rather than a hue-shifted copy of another one.
  studioLana: "/showcase/coach-lana-shoulder-bag-23-chocolate.webp",
  studioSoho: "/showcase/coach-chocolate-brown-shoulder-bag.webp",
};

interface RawColourway {
  name: string;
  image: string;
  sku: string;
  inventory: number;
  /** Omit to inherit the style's price / compare-at price. `0` = no promo. */
  price?: number;
  compareAtPrice?: number;
}

interface RawProduct {
  name: string;
  price: number;
  compareAtPrice?: number;
  category: string;
  subcategory: string;
  gender: string;
  collection: string | null;
  image: string;
  description: string;
  isNew: boolean;
  isFeatured: boolean;
  inventory: number;
  sku: string;
  colourways?: RawColourway[];
}

const RAW: RawProduct[] = [
  {
    name: "Tabby Shoulder Bag 26",
    price: 450,
    compareAtPrice: 520,
    category: "Bags",
    subcategory: "Shoulder Bags",
    gender: "Women",
    collection: "Tabby",
    image: IMG.shoulder,
    description:
      "A modern take on an archival 1970s Coach design, crafted of polished pebble leather with Signature hardware and an adjustable strap.",
    isNew: true,
    isFeatured: true,
    inventory: 14,
    sku: "C0142-CHK-U26",
    // Three colourways so the PDP demonstrates the full matrix: a promo that
    // comes and goes, a price difference, low stock and a sold-out colour.
    colourways: [
      {
        name: "Chalk Grey",
        image: IMG.shoulder,
        sku: "C0142-CHK-U26",
        inventory: 14,
        price: 450,
        compareAtPrice: 520,
      },
      {
        name: "Chocolate",
        image: IMG.studioLana,
        sku: "C0142-CHO-U26",
        inventory: 3,
        price: 465,
        compareAtPrice: 0,
      },
      {
        name: "Burnished Brown",
        image: IMG.studioSoho,
        sku: "C0142-BRN-U26",
        inventory: 0,
        price: 450,
        compareAtPrice: 520,
      },
    ],
  },
  {
    name: "Soft Tabby Hobo",
    price: 495,
    category: "Bags",
    subcategory: "Hobo Bags",
    gender: "Women",
    collection: "Tabby",
    image: IMG.hobo,
    description:
      "The Soft Tabby reimagines our structured take on an archival design with a relaxed, slouchy feel in luxurious pebble leather.",
    isNew: true,
    isFeatured: true,
    inventory: 11,
    sku: "C1360-BK-HO",
  },
  {
    name: "Willow Chain Crossbody",
    price: 395,
    compareAtPrice: 450,
    category: "Bags",
    subcategory: "Crossbody Bags",
    gender: "Women",
    collection: "Willow",
    image: IMG.chain,
    description:
      "Not too big, not too small — Willow carries daily essentials in refined, lightweight leather.",
    isNew: false,
    isFeatured: true,
    inventory: 18,
    sku: "C1434-TN-SD",
  },
  {
    name: "Heritage Canvas Tote",
    price: 495,
    compareAtPrice: 550,
    category: "Bags",
    subcategory: "Totes",
    gender: "Women",
    collection: "Heritage",
    image: IMG.tote,
    description:
      "A generous canvas tote trimmed in leather, sized for work, travel and everything in between.",
    isNew: false,
    isFeatured: false,
    inventory: 9,
    sku: "C1337-CM-TT",
  },
  {
    name: "Hitch Backpack",
    price: 350,
    category: "Bags",
    subcategory: "Backpacks",
    gender: "Unisex",
    collection: "Hitch",
    image: IMG.backpack,
    description:
      "A utility-inspired backpack with multiple compartments, crafted for everyday ease and modern city living.",
    isNew: true,
    isFeatured: false,
    inventory: 22,
    sku: "C0987-OL-XB",
  },
  {
    name: "Bleecker Suede Derby",
    price: 295,
    compareAtPrice: 330,
    category: "Shoes",
    subcategory: "Lace-ups",
    gender: "Unisex",
    collection: "Footwear",
    image: IMG.derby,
    description:
      "A lug-sole derby in soft suede with a cushioned footbed — polished enough for the office, easy enough for the weekend.",
    isNew: true,
    isFeatured: false,
    inventory: 30,
    sku: "C5112-GRN-LW",
  },
  {
    name: "Mercury Lug Boot",
    price: 525,
    category: "Shoes",
    subcategory: "Boots",
    gender: "Women",
    collection: "Footwear",
    image: IMG.boot,
    description:
      "A sturdy lug-sole boot with refined leather uppers, made to carry you through every season in comfort.",
    isNew: true,
    isFeatured: false,
    inventory: 12,
    sku: "C5230-BLK-BT",
  },
  {
    name: "Slim Accordion Wallet",
    price: 225,
    category: "Wallets",
    subcategory: "Bifold & Slim",
    gender: "Men",
    collection: null,
    image: IMG.wallet,
    description:
      "A slim, accordion-style wallet with organized card slots and a secure bill compartment in supple pebble leather.",
    isNew: false,
    isFeatured: false,
    inventory: 25,
    sku: "C7714-BRN-WL",
  },
  {
    name: "Turnlock Card Case",
    price: 145,
    compareAtPrice: 170,
    category: "Wallets",
    subcategory: "Card Cases",
    gender: "Women",
    collection: null,
    image: IMG.wallet,
    description:
      "A compact card case with our signature Turnlock closure — fits neatly in smaller bags while keeping everything organized.",
    isNew: false,
    isFeatured: false,
    inventory: 40,
    sku: "C7740-CTN-CC",
  },
];

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Demo rows shaped like a Prisma `Product` for drop-in use in server code. */
export const DEMO_PRODUCT_ROWS: DemoProductRow[] = RAW.map((p, i) => ({
  id: `demo-${i + 1}`,
  slug: slugify(p.name),
  name: p.name,
  description: p.description,
  price: dec(p.price),
  compareAtPrice: p.compareAtPrice !== undefined ? dec(p.compareAtPrice) : null,
  currency: "EUR",
  category: p.category,
  subcategory: p.subcategory,
  gender: p.gender,
  collection: p.collection,
  images: [p.image],
  sku: p.sku,
  inventory: p.inventory,
  isNew: p.isNew,
  isFeatured: p.isFeatured,
  status: "ACTIVE",
  createdAt: new Date(Date.UTC(2026, 10, 1, 12, 0, RAW.length - i)),
  colourways: p.colourways?.map((colour) => ({
    name: colour.name,
    images: [colour.image],
    sku: colour.sku,
    price: colour.price ?? p.price,
    compareAtPrice: colour.compareAtPrice,
    inventory: colour.inventory,
  })),
}));

/** Serialized form for the public JSON API (labels formatted in EUR). */
export const DEMO_SERIALIZED_PRODUCTS: SerializedProduct[] =
  DEMO_PRODUCT_ROWS.map(serializeProduct);

/** Single demo product by id (ACTIVE only). */
export function demoProductById(id: string): DemoProductRow | null {
  return DEMO_PRODUCT_ROWS.find((p) => p.id === id && p.status === "ACTIVE") ?? null;
}

/** Single demo product by slug (ACTIVE only) — mirrors the DB's unique slug. */
export function demoProductBySlug(slug: string): DemoProductRow | null {
  return DEMO_PRODUCT_ROWS.find((p) => p.slug === slug && p.status === "ACTIVE") ?? null;
}

/**
 * Mirrors the category page's slug→filter logic against the demo catalog so
 * category routes render meaningful products without a database.
 */
export function demoProductsForCategory(slug: string): DemoProductRow[] {
  let rows = DEMO_PRODUCT_ROWS.filter((p) => p.status === "ACTIVE");

  if (slug === "women" || slug.startsWith("women-")) {
    rows = rows.filter((p) => p.gender === "Women" || p.gender === "Unisex");
  } else if (slug === "men" || slug.startsWith("men-")) {
    rows = rows.filter((p) => p.gender === "Men" || p.gender === "Unisex");
  }

  if (slug.includes("bags")) rows = rows.filter((p) => p.category === "Bags");
  else if (slug.includes("shoes")) rows = rows.filter((p) => p.category === "Shoes");
  else if (slug.includes("wallets")) rows = rows.filter((p) => p.category === "Wallets");
  else if (slug.includes("accessories")) rows = [];
  else if (slug.includes("leather-goods")) rows = rows.filter((p) => p.category === "Wallets");
  else if (slug.includes("ready-to-wear")) rows = [];

  if (slug.includes("new")) rows = rows.filter((p) => p.isNew);
  else if (slug.includes("sale")) rows = rows.filter((p) => p.compareAtPrice !== null);

  if (slug.includes("tabby")) {
    rows = rows.filter((p) => p.collection === "Tabby" || p.collection === "Soft Tabby");
  } else if (slug.includes("season-edit")) {
    rows = rows.filter((p) => p.isFeatured);
  } else if (slug.includes("gifts")) {
    rows = rows.filter((p) => ["Bags", "Wallets", "Accessories"].includes(p.category));
  }

  if (slug === "denim") return [];

  return rows.sort(
    (a, b) =>
      Number(b.isNew) - Number(a.isNew) ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

/** Related demo products for a PDP: same category first, topped up to 8. */
export function demoRelatedProducts(category: string, excludeId: string): DemoProductRow[] {
  const pool = DEMO_PRODUCT_ROWS.filter((p) => p.id !== excludeId);
  const same = pool.filter((p) => p.category === category);
  const rest = pool.filter((p) => p.category !== category);
  return [...same, ...rest].slice(0, 8);
}

export interface DemoCampaign {
  id: string;
  title: string;
  subtitle: string;
  image: string;
  link: string;
  isFeatured: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

const CAMPAIGN_AT = "2026-11-01T12:00:00.000Z";

/** Demo editorial campaigns for /api/campaigns when no database is present. */
export const DEMO_CAMPAIGNS: DemoCampaign[] = [
  {
    id: "demo-campaign-1",
    title: "Shoulder Bags",
    subtitle: "Iconic silhouettes built for daily luxury",
    image: IMG.shoulder,
    link: "/category/women-bags",
    isFeatured: true,
    displayOrder: 1,
    createdAt: CAMPAIGN_AT,
    updatedAt: CAMPAIGN_AT,
  },
  {
    id: "demo-campaign-2",
    title: "New Shoes",
    subtitle: "Step into modern elegance",
    image: IMG.derby,
    link: "/category/women-shoes",
    isFeatured: false,
    displayOrder: 2,
    createdAt: CAMPAIGN_AT,
    updatedAt: CAMPAIGN_AT,
  },
];




