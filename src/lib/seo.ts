/**
 * Central SEO helpers for COACH 1 — pure English site with hard
 * country targeting for: US, CA, CH, PH, AU, HU, PL.
 */

export const SITE_NAME = "COACH 1";
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://coach-truthout.vercel.app";
export const SITE_IMAGE = `${SITE_URL}/og-image.png`;
export const SITE_DESCRIPTION =
  "COACH 1 is an independent online boutique for hand-picked luxury bags, shoes, and accessories. Complimentary express shipping and 30-day returns on every order.";

/** Target markets (pure English + country signals). */
export const TARGET_COUNTRIES = [
  { code: "US", hreflang: "en-US", currency: "USD", name: "United States" },
  { code: "CA", hreflang: "en-CA", currency: "CAD", name: "Canada" },
  { code: "CH", hreflang: "en-CH", currency: "CHF", name: "Switzerland" },
  { code: "PH", hreflang: "en-PH", currency: "PHP", name: "Philippines" },
  { code: "AU", hreflang: "en-AU", currency: "AUD", name: "Australia" },
  { code: "HU", hreflang: "en-HU", currency: "HUF", name: "Hungary" },
  { code: "PL", hreflang: "en-PL", currency: "PLN", name: "Poland" },
] as const;

/**
 * Build hreflang alternates that all point at the same English URL.
 * Google uses these to understand geo-targeting for pure-English sites.
 */
export function buildHreflangAlternates(path = "/"): Record<string, string> {
  const clean = path.startsWith("/") ? path : `/${path}`;
  const url = `${SITE_URL}${clean === "/" ? "" : clean}`;
  const languages: Record<string, string> = {
    "x-default": url,
  };
  for (const c of TARGET_COUNTRIES) {
    languages[c.hreflang] = url;
  }
  return languages;
}

/** Organization + WebSite JSON-LD for the root layout. */
export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: SITE_URL,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL}/icon.svg`,
        },
        sameAs: [],
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer service",
          availableLanguage: "English",
        },
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        publisher: { "@id": `${SITE_URL}/#organization` },
        inLanguage: "en",
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${SITE_URL}/category/{search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

/** Rich Product JSON-LD. */
export function buildProductJsonLd(product: {
  id: string;
  name: string;
  description: string | null;
  sku: string | null;
  category: string;
  images: string[];
  price: number;
  currency: string;
  inventory: number;
  compareAtPrice?: number | null;
  slug?: string;
}) {
  const url = `${SITE_URL}/product/${product.id}`;
  const offer: Record<string, unknown> = {
    "@type": "Offer",
    url,
    price: product.price,
    priceCurrency: product.currency || "USD",
    availability:
      product.inventory > 0
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    itemCondition: "https://schema.org/NewCondition",
    seller: {
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
    },
  };

  if (product.compareAtPrice && product.compareAtPrice > product.price) {
    offer.priceValidUntil = new Date(
      Date.now() + 90 * 24 * 60 * 60 * 1000
    )
      .toISOString()
      .slice(0, 10);
  }

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description:
      product.description ??
      `Shop ${product.name} at ${SITE_NAME} — hand-picked luxury with complimentary shipping and 30-day returns.`,
    sku: product.sku ?? product.id,
    mpn: product.sku ?? product.id,
    category: product.category,
    image: product.images.length > 0 ? product.images : undefined,
    brand: {
      "@type": "Brand",
      name: SITE_NAME,
    },
    offers: offer,
    url,
  };
}

/** BreadcrumbList JSON-LD. */
export function buildBreadcrumbJsonLd(
  items: { name: string; path: string }[]
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  };
}

/** CollectionPage / category JSON-LD. */
export function buildCollectionJsonLd(opts: {
  name: string;
  description: string;
  path: string;
  productCount?: number;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: opts.name,
    description: opts.description,
    url: `${SITE_URL}${opts.path}`,
    isPartOf: { "@id": `${SITE_URL}/#website` },
    inLanguage: "en",
    ...(typeof opts.productCount === "number"
      ? {
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: opts.productCount,
          },
        }
      : {}),
  };
}
