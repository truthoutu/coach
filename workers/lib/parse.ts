/**
 * Coach PDP → product, with no I/O at all.
 *
 * Lives in `lib/` rather than in the bot for one reason: the writer imports it
 * at module scope, and a bot has import-time side effects (`boot()` writes an
 * AgentRun row, `env` throws on a missing variable). Keeping the parser pure
 * means it can be replayed against a saved page — which is how the
 * carousel-vs-product bug below was found.
 */

export type Extracted = {
  name: string;
  price: number;
  color: string;
  category: string;
  sku: string | null;
  description: string;
  images: string[];
};

type Json = Record<string, unknown>;

const COLORS = [
  "black", "brown", "tan", "white", "chalk", "pink", "green", "blue", "red",
  "cream", "navy", "grey", "gray", "beige", "gold", "silver", "burgundy",
];

const LD_JSON = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

/** scene7 asset URLs, with or without their `?$transform$` suffix. */
const SCENE7 = /https?:\/\/[a-z0-9.-]*scene7\.com\/is\/image\/[A-Za-z0-9_/.-]+/gi;

function toNumber(value: unknown): number {
  const parsed = Number(String(value ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Which department a PDP belongs to — the same five buckets coach.com
 * merchandises and the storefront navigates (`/category/women-bags`,
 * `/category/women-shoes`, `/category/women-leather-goods`,
 * `/category/women-accessories`, `/category/women-ready-to-wear`).
 *
 * The strings must match `buildWhere()` in
 * `src/app/(storefront)/category/[slug]/page.tsx` exactly, or the department
 * page silently returns nothing — that is why the casing is `Ready-To-Wear`
 * and `Wallets`, not the other way round.
 *
 * JSON-LD carries no category for these PDPs (only name/price/sku/image/brand),
 * so this is a name classifier. Order is the whole design:
 *   charm / strap → "Cherry Bag Charm" and "Crossbody Chain Strap" are
 *                   accessories, not bags; these are the only bag-adjacent
 *                   names that must win before the bag words are tested
 *   bags          → next, because "Belt Bag" and "Card Holder Bag" are bags
 *   wallets       → "Zip Card Case" is small leather goods
 *   shoes         → before ready-to-wear, since "Loafer" never appears in a coat
 *   ready-to-wear
 *   accessories   → last real test; anything unmatched is a bag
 * Word boundaries keep "slider bracelet" out of footwear and "Top Handle" out
 * of ready-to-wear.
 */
export function categoryFor(name: string): string {
  if (/charm|keychain|key ring/i.test(name)) return "Accessories";
  if (/chain strap|crossbody strap|replacement strap|guitar strap|webbing strap/i.test(name)) {
    return "Accessories";
  }
  if (/bag|tote|crossbody|hobo|satchel|clutch|backpack|purse|bucket|swinger/i.test(name)) {
    return "Bags";
  }
  if (/wallet|card case|card holder|money clip|wristlet|passport case|zip case/i.test(name)) {
    return "Wallets";
  }
  if (
    /shoe|sneaker|sandal|boot|loafer|heel|mule|pump|slipper|espadrille|oxford|derby|footwear|runner|trainer|\bslides?\b/i.test(
      name,
    )
  ) {
    return "Shoes";
  }
  if (
    /dress(?!er)|jacket|coat|sweater|shirt|skirt|trouser|denim|cardigan|hoodie|parka|blazer|trench|pullover|\bvest\b|jumpsuit|romper|legging|pants?\b|\bshorts\b|\btee\b/i.test(
      name,
    )
  ) {
    return "Ready-To-Wear";
  }
  if (
    /belt|scarf|\bhats?\b|glove|jewel|bracelet|earring|necklace|sunglasses|watch|\bsocks?\b|\btie\b|strap|scrunchie/i.test(
      name,
    )
  ) {
    return "Accessories";
  }
  return "Bags";
}

function skuFromUrl(url: string): string | null {
  const match = url.match(/\/([A-Z]{2,3}\d{2,4}(?:-[A-Z0-9]{2,8})?)\.html/i);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Every JSON-LD node on the page, `@graph` flattened.
 *
 * A Coach PDP ships ~49 blocks: exactly one `Product`, ~48 `ProductGroup`
 * (the "you may also like" carousel), plus Organization/WebPage/Breadcrumb.
 * Matching `@type` with /product/i — what this used to do — hits a ProductGroup
 * first: no `sku`, `offers: null`, and the name of some *other* bag. That is a
 * wrong-product import with a plausible price, the worst failure available.
 * `Product` is matched exactly.
 */
function ldNodes(html: string): Json[] {
  const nodes: Json[] = [];
  for (const match of html.matchAll(LD_JSON)) {
    try {
      const parsed: unknown = JSON.parse(match[1].trim());
      for (const node of Array.isArray(parsed) ? parsed : [parsed]) {
        if (!node || typeof node !== "object") continue;
        const record = node as Json;
        nodes.push(record);
        const graph = record["@graph"];
        if (Array.isArray(graph)) {
          for (const child of graph) if (child && typeof child === "object") nodes.push(child as Json);
        }
      }
    } catch {
      // one malformed block must not lose the page
    }
  }
  return nodes;
}

function typeOf(node: Json): string[] {
  const raw = node["@type"];
  return (Array.isArray(raw) ? raw : [raw]).map((value) => String(value ?? "").toLowerCase());
}

const isProductNode = (node: Json) => typeOf(node).includes("product");

/**
 * The `Product` node that belongs to *this* page.
 *
 * A Coach PDP carries 55 nodes typed `Product` — the "you may also like" rail
 * ships complete Product objects, not only ProductGroups. Taking the first one
 * is correct on the page we tested and one markup reorder away from importing a
 * neighbour's bag at a plausible price. So: prefer the node whose `url`/`@id`
 * contains this URL's own last two path segments (`signature-bag-charm`,
 * `1635`), and only fall back to the first match when nothing claims the page.
 */
function pickProduct(html: string, url: string): Json | null {
  const products = ldNodes(html).filter(isProductNode);
  if (products.length === 0) return null;

  const segments = url
    .split("?")[0]
    .replace(/\.html$/i, "")
    .split("/")
    .filter(Boolean)
    .slice(-2);

  if (segments.length > 0) {
    const hit = products.find((node) => {
      const ref = node.url ?? node["@id"] ?? node.mainEntityOfPage;
      if (typeof ref !== "string") return false;
      return segments.every((segment) => ref.includes(segment));
    });
    if (hit) return hit;
  }

  return products[0];
}

/** `.../is/image/Coach/1635_b4b4_a0?$desktopProduct$` → `1635_b4b4` */
function assetStem(remoteUrl: string): string {
  const path = remoteUrl.split("?")[0];
  const asset = path.slice(path.lastIndexOf("/") + 1);
  return asset.replace(/_a\d+$/i, "");
}


/**
 * JSON-LD carries a single image; the HTML carries the rest.
 *
 * The `Product` block for a Coach bag lists one `image`, but the document also
 * references `..._a0` (front) and `..._a88` (Coach's second angle) under the
 * same asset stem. Anything whose stem differs — other colourways like
 * `1635_lhslv`, or a carousel item — is dropped, so a product never ends up
 * wearing another bag's photo.
 */
function harvestImages(html: string, fromJsonLd: string[]): string[] {
  const stems = new Set(fromJsonLd.map(assetStem).filter(Boolean));
  const byAsset = new Map<string, string>();

  if (stems.size > 0) {
    for (const match of html.matchAll(SCENE7)) {
      const url = match[0].split("?")[0];
      const asset = url.slice(url.lastIndexOf("/") + 1);
      if (![...stems].some((stem) => asset === stem || asset.startsWith(`${stem}_`))) continue;
      byAsset.set(asset, url);
    }
  }

  // `_a0` is the main shot; everything else follows in natural order.
  const ordered = [...byAsset.entries()].sort(([a], [b]) => {
    const rank = (asset: string) => (/_a0$/i.test(asset) ? 0 : 1);
    return rank(a) - rank(b) || a.localeCompare(b);
  });

  const out = ordered.map(([, url]) => url);
  for (const url of fromJsonLd) out.push(url);
  return [...new Set(out.map((url) => url.split("?")[0]))];
}

/**
 * HTML in, structured product out.
 *
 * Returns `null` only when the page parsed but is not sellable (no name, no
 * price) — a blocked or geo-shelled page never reaches here, `lib/fetch.ts`
 * rejects it first with a message worth reading.
 */
export function parseProductHtml(html: string, url: string): Extracted | null {
  const product = pickProduct(html, url);
  if (!product) return null;

  const name = String(product.name ?? "").trim();
  const description = String(product.description ?? "").trim();
  const jsonLdImages = (Array.isArray(product.image) ? product.image : [product.image]).filter(
    (entry): entry is string => typeof entry === "string",
  );

  const offers = product.offers;
  const offer = (Array.isArray(offers) ? offers[0] : offers) as Json | undefined;
  const price = toNumber(offer?.price ?? offer?.lowPrice);

  // `1635  B4/B4` — the variant sku, whitespace-collapsed and slash-free so it
  // survives slugify and stays readable in the admin.
  const rawSku = product.sku ? String(product.sku).replace(/\s+/g, " ").replace(/\//g, "-").trim() : "";
  const sku = rawSku || skuFromUrl(url);

  let color = String(product.color ?? "").trim().toLowerCase();
  if (!color) {
    const match = name.match(new RegExp(`\\b(${COLORS.join("|")})\\b`, "i"));
    color = match ? match[1].toLowerCase() : "multi";
  }

  let images = harvestImages(html, jsonLdImages);
  if (images.length === 0) {
    const og = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    if (og) images = [og[1]];
  }

  if (!name || price <= 0) return null;

  return {
    name,
    price,
    color,
    category: categoryFor(name),
    sku,
    description,
    images: images.slice(0, 2),
  };
}
