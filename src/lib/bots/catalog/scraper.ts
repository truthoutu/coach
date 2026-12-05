import { CatalogBotOptions } from "./types";

const DEFAULT_SOURCE_URL = "https://world.coach.com/pt";
const DEFAULT_MAX_PRODUCTS = 200;
const RATE_LIMIT_MS = 1000;
const USER_AGENT = "Coach-Catalog-Bot/1.0";

interface FetchOptions {
  url: string;
  retries?: number;
  timeout?: number;
}

async function fetchWithRetry({ url, retries = 3, timeout = 15000 }: FetchOptions): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { "user-agent": USER_AGENT },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      return response;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
  }

  clearTimeout(timeoutId);
  throw lastError || new Error(`Failed to fetch ${url}`);
}

async function rateLimitedFetch(url: string, lastFetchTime: number): Promise<Response> {
  const now = Date.now();
  const elapsed = now - lastFetchTime;
  if (elapsed < RATE_LIMIT_MS) {
    await new Promise((r) => setTimeout(r, RATE_LIMIT_MS - elapsed));
  }
  return fetchWithRetry({ url });
}

export async function discoverProductUrls(sourceUrl: string, maxProducts: number): Promise<string[]> {
  const response = await fetchWithRetry({ url: sourceUrl });
  if (!response.ok) throw new Error(`Catalog source returned ${response.status}`);
  const html = await response.text();

  const productLinkRegex = /href=["']([^"']*\/products\/[^"']+)["']/gi;
  const links = [...html.matchAll(productLinkRegex)].map((match) => match[1]);
  const uniqueLinks = [...new Set(links)].slice(0, maxProducts);

  return uniqueLinks.map((link) => link.startsWith("http") ? link : `https://world.coach.com${link}`);
}

export async function scrapeProductPage(url: string): Promise<string> {
  const response = await fetchWithRetry({ url });
  if (!response.ok) throw new Error(`Product page returned ${response.status}`);
  return response.text();
}

export async function scrapeCategoryPage(url: string, lastFetchTime: number): Promise<{ html: string; nextFetchTime: number }> {
  const response = await rateLimitedFetch(url, lastFetchTime);
  if (!response.ok) throw new Error(`Category page returned ${response.status}`);
  const html = await response.text();
  return { html, nextFetchTime: Date.now() };
}

export function createScraperOptions(options: CatalogBotOptions = {}) {
  return {
    sourceUrl: options.sourceUrl || process.env.CATALOG_SOURCE_URL || DEFAULT_SOURCE_URL,
    maxProducts: options.maxProducts || Number(process.env.CATALOG_MAX_PRODUCTS) || DEFAULT_MAX_PRODUCTS,
    dryRun: options.dryRun !== false,
    onlyPriceCheck: options.onlyPriceCheck === true,
  };
}