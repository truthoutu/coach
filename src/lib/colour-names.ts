/**
 * Shared colour vocabulary.
 *
 * One table feeds three places so they can never disagree about what a colour
 * is called: the little swatch dots on product cards (`ProductSwatches`), the
 * colourway names on the product page (`product-variants`) and the admin's
 * dominant-colour suggestion (`lib/colour/dominant-colour`).
 *
 * Labels intentionally stay in the house's plain-English register
 * ("Chocolate", "Black", "Cognac") rather than marketing names, because the
 * label is also what gets typed into a product description.
 */
export interface ColourKeyword {
  match: RegExp;
  label: string;
  hex: string;
}

export const COLOR_KEYWORDS: ColourKeyword[] = [
  { match: /chocolate|espresso|coffee|cocoa/i, label: "Chocolate", hex: "#4a2c1d" },
  { match: /black|noir|midnight/i, label: "Black", hex: "#1a1a1a" },
  { match: /white|chalk|ivory|optic/i, label: "White", hex: "#f4f1ea" },
  { match: /beige|sand|ecru|oat|taupe|stone/i, label: "Beige", hex: "#d9cbb8" },
  { match: /brown|saddle|tan|cognac|walnut|mahogany|oak/i, label: "Brown", hex: "#6b4a2f" },
  { match: /gold|brass|khaki|mustard/i, label: "Gold", hex: "#b08d3e" },
  { match: /silver|platinum|chrome|pewter/i, label: "Silver", hex: "#c9ccd1" },
  { match: /red|crimson|scarlet|cherry|burgundy|oxblood|wine/i, label: "Red", hex: "#8e2f32" },
  { match: /pink|blush|rose|fuchsia|magenta/i, label: "Pink", hex: "#e3a7b4" },
  { match: /orange|terracotta|rust|amber|coral/i, label: "Orange", hex: "#c96f3b" },
  { match: /yellow|lemon|saffron/i, label: "Yellow", hex: "#d9b64a" },
  { match: /green|sage|olive|forest|emerald|mint|moss/i, label: "Green", hex: "#4a5d43" },
  { match: /blue|navy|denim|indigo|sky|cobalt|teal/i, label: "Blue", hex: "#2e4a68" },
  { match: /purple|violet|lavender|plum|lilac/i, label: "Purple", hex: "#6d5a7e" },
  { match: /grey|gray|charcoal|slate|smoke|ash/i, label: "Grey", hex: "#8a8d90" },
  { match: /multi|print|floral|signature|canvas|jacquard/i, label: "Patterned", hex: "#b9a88f" },
];

/**
 * Keyword hits in table order, de-duplicated by label. "Patterned" is a
 * category, not a colourway, so callers that name a leather colour drop it.
 */
export function matchColours(text: string, limit = 4): ColourKeyword[] {
  const found: ColourKeyword[] = [];
  for (const entry of COLOR_KEYWORDS) {
    if (entry.match.test(text) && !found.some((item) => item.label === entry.label)) {
      found.push(entry);
    }
    if (found.length >= limit) break;
  }
  return found;
}

/** Hex for a known colour label (used by swatch dots and admin suggestions). */
export function hexForColourName(name: string): string {
  const normalised = name.trim().toLowerCase();
  const hit = COLOR_KEYWORDS.find((entry) => entry.label.toLowerCase() === normalised);
  return hit?.hex ?? "#cbbfae";
}

/** URL/`key`-safe colour slug: "Chocolate Brown" → "chocolate-brown". */
export function slugifyColour(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}
