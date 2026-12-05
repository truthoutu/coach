export interface ScrapedProduct {
  sku: string;
  name: string;
  price: number;
  compareAtPrice: number | null;
  currency: string;
  category: string;
  subcategory: string | null;
  gender: string;
  collection: string | null;
  images: string[];
  description: string | null;
  slug: string;
  colorVariant: string | null;
  isNew: boolean;
  isFeatured: boolean;
  sourceUrl: string;
  scrapedAt: Date;
}

export interface CatalogBotResult {
  productsProcessed: number;
  productsCreated: number;
  productsUpdated: number;
  priceDriftFlags: PriceDriftFlag[];
  errors: string[];
  dryRun: boolean;
}

export interface PriceDriftFlag {
  sku: string;
  productId: string;
  oldPrice: number;
  newPrice: number;
  driftPercent: number;
  currency: string;
  detectedAt: Date;
}

export interface CatalogBotOptions {
  sourceUrl?: string;
  maxProducts?: number;
  dryRun?: boolean;
  onlyPriceCheck?: boolean;
}