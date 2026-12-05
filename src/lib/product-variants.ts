import { matchColours, slugifyColour } from "./colour-names";

/**
 * Colourways, not "variants".
 *
 * The merchandising team only ever splits a style by leather colour — size and
 * hardware are fixed per style — so one colourway carries everything that
 * actually changes on the page: its own photographs, SKU, price and stock.
 * Resolving a product into colourways in one place keeps the product page, the
 * cart API and the sticky bar reading from the same numbers.
 */
export interface ColourwaySeed {
  /** Stable slug. Optional — defaults to the slugified name. */
  key?: string;
  name: string;
  images?: string[] | null;
  sku?: string | null;
  price?: number | null;
  compareAtPrice?: number | null;
  inventory?: number | null;
}

export interface Colourway {
  key: string;
  name: string;
  /** Never empty — falls back to the parent product's gallery. */
  images: string[];
  sku: string | null;
  price: number;
  compareAtPrice: number | null;
  inventory: number;
}

export interface VariantSource {
  id: string;
  name: string;
  description?: string | null;
  images?: string[] | null;
  sku?: string | null;
  price: number;
  compareAtPrice?: number | null;
  inventory?: number | null;
  colourways?: ColourwaySeed[] | null;
}

function cleanImages(images: string[] | null | undefined, fallback: string | null | undefined): string[] {
  const list = (images ?? []).filter((src): src is string => typeof src === "string" && src.trim().length > 0);
  if (list.length > 0) return list;
  const backstop = typeof fallback === "string" && fallback.trim().length > 0 ? [fallback] : [];
  return backstop;
}

function positivePrice(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function stockLevel(value: number | null | undefined, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.floor(value));
  return Math.max(0, Math.floor(fallback));
}

/**
 * Best-effort colour name for products that have no colourway records yet:
 * the copy almost always mentions the leather ("in polished pebble leather").
 */
export function colourNameFromCopy(name: string, description?: string | null): string {
  const hits = matchColours(`${name} ${description ?? ""}`, 6).filter((hit) => hit.label !== "Patterned");
  return hits[0]?.label ?? "Signature";
}

/**
 * Turns any product — demo fixture or Prisma row — into a non-empty list of
 * colourways. Products without explicit seeds get exactly one, built from the
 * product's own gallery, SKU, price and stock, so every downstream component
 * can rely on `colourways[0]` existing.
 */
export function resolveColourways(source: VariantSource): Colourway[] {
  const fallbackGallery = cleanImages(source.images, null);
  const basePrice = positivePrice(source.price) ?? 0;
  const baseInventory = stockLevel(source.inventory, 0);
  const seeds = (source.colourways ?? []).filter(
    (seed): seed is ColourwaySeed => Boolean(seed) && typeof seed.name === "string" && seed.name.trim().length > 0,
  );

  if (seeds.length > 0) {
    const usedKeys = new Set<string>();
    return seeds.map((seed, index) => {
      const name = seed.name.trim();
      const slug = slugifyColour(seed.key ?? name) || `colour-${index + 1}`;
      let key = slug;
      let suffix = 2;
      while (usedKeys.has(key)) key = `${slug}-${suffix++}`;
      usedKeys.add(key);

      const price = positivePrice(seed.price) ?? basePrice;
      const compareAt =
        seed.compareAtPrice === undefined || seed.compareAtPrice === null
          ? (positivePrice(source.compareAtPrice) ?? null)
          : positivePrice(seed.compareAtPrice);

      return {
        key,
        name,
        images: cleanImages(seed.images, fallbackGallery[0] ?? null),
        sku: seed.sku ?? source.sku ?? null,
        price,
        compareAtPrice: compareAt !== null && compareAt > price ? compareAt : null,
        inventory: stockLevel(seed.inventory, baseInventory),
      };
    });
  }

  const name = colourNameFromCopy(source.name, source.description);
  const compareAt = positivePrice(source.compareAtPrice);
  return [
    {
      key: slugifyColour(name) || "signature",
      name,
      images: fallbackGallery,
      sku: source.sku ?? null,
      price: basePrice,
      compareAtPrice: compareAt !== null && compareAt > basePrice ? compareAt : null,
      inventory: baseInventory,
    },
  ];
}

/**
 * Cart line identity. The first colourway keeps the bare product id so
 * baskets created before colourways existed still merge into the same line.
 */
export function cartLineIdFor(productId: string, colourway: Colourway, isFirstColourway: boolean): string {
  return isFirstColourway ? productId : `${productId}::${colourway.key}`;
}

/** Human-readable stock state for the PDP and sticky bar. */
export function stockLabel(inventory: number, lowThreshold = 4): string {
  if (inventory <= 0) return "Sold Out";
  if (inventory <= lowThreshold) return `Only ${inventory} Left`;
  return "In Stock";
}
