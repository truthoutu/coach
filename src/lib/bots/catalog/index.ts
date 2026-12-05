import { PrismaClient } from "@prisma/client";
import { CatalogBotOptions, CatalogBotResult, ScrapedProduct } from "./types";
import { createScraperOptions, discoverProductUrls, scrapeProductPage } from "./scraper";
import { parseProductPage } from "./parser";
import { runCatalogImport } from "./dedupe";
import { mirrorAllProductsImages } from "./image-mirror";

const prisma = new PrismaClient();

export async function runCatalogBot(options: CatalogBotOptions = {}): Promise<CatalogBotResult> {
  const config = createScraperOptions(options);
  const sourceUrl = config.sourceUrl;

  console.log(`[CatalogBot] Starting catalog import from ${sourceUrl}`);
  console.log(`[CatalogBot] Max products: ${config.maxProducts}, Dry run: ${config.dryRun}`);

  let productUrls: string[] = [];

  try {
    if (config.onlyPriceCheck) {
      console.log("[CatalogBot] Price check mode - fetching existing product URLs from database");
      const existingProducts = await prisma.product.findMany({
        where: { sku: { not: null }, status: "ACTIVE" },
        select: { sku: true },
        take: config.maxProducts,
      });
      productUrls = existingProducts
        .filter((p): p is { sku: string } => typeof p.sku === "string" && p.sku.length > 0)
        .map((p) => `https://world.coach.com/pt/products/${p.sku.toLowerCase().replace("/", "%2F")}.html`)
        .filter((u) => u.includes("/products/"));
    } else {
      console.log("[CatalogBot] Discovering product URLs from category pages...");
      productUrls = await discoverProductUrls(sourceUrl, config.maxProducts);
    }

    console.log(`[CatalogBot] Found ${productUrls.length} product URLs`);

    const scrapedProducts: ScrapedProduct[] = [];

    for (let i = 0; i < productUrls.length; i++) {
      const url = productUrls[i];
      try {
        console.log(`[CatalogBot] Scraping ${i + 1}/${productUrls.length}: ${url}`);
        const html = await scrapeProductPage(url);
        const product = parseProductPage(html, url);
        scrapedProducts.push(product);
      } catch (error) {
        console.error(`[CatalogBot] Failed to scrape ${url}:`, error);
      }

      if (i < productUrls.length - 1) {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }

    console.log(`[CatalogBot] Successfully scraped ${scrapedProducts.length} products`);

    if (scrapedProducts.length > 0 && !config.dryRun) {
      console.log("[CatalogBot] Mirroring images to Cloudinary...");
      const productsWithMirroredImages = await mirrorAllProductsImages(scrapedProducts);
      scrapedProducts.splice(0, scrapedProducts.length, ...productsWithMirroredImages);
    }

    console.log("[CatalogBot] Running deduplication and upsert...");
    const result = await runCatalogImport(prisma, scrapedProducts, config.dryRun);

    console.log(`[CatalogBot] Complete: ${result.productsCreated} created, ${result.productsUpdated} updated, ${result.priceDriftFlags.length} price drift flags`);
    if (result.errors.length > 0) {
      console.warn(`[CatalogBot] Errors: ${result.errors.length}`);
    }

    return result;
  } finally {
    await prisma.$disconnect();
  }
}

export async function runCatalogPriceCheck(options: CatalogBotOptions = {}): Promise<CatalogBotResult> {
  return runCatalogBot({ ...options, onlyPriceCheck: true });
}