import * as cheerio from "cheerio";
import { ScrapedProduct } from "./types";

function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function extractPrice(text: string): { price: number; compareAtPrice: number | null; currency: string } {
  const cleaned = text.replace(/[^\d.,€$£]/g, "");
  const eurMatch = cleaned.match(/(\d+[.,]?\d*)\s*€/);
  const usdMatch = cleaned.match(/\$(\d+[.,]?\d*)/);
  const gbpMatch = cleaned.match(/£(\d+[.,]?\d*)/);

  let price = 0;
  let currency = "EUR";

  if (eurMatch) {
    price = parseFloat(eurMatch[1].replace(",", "."));
    currency = "EUR";
  } else if (usdMatch) {
    price = parseFloat(usdMatch[1].replace(",", "."));
    currency = "USD";
  } else if (gbpMatch) {
    price = parseFloat(gbpMatch[1].replace(",", "."));
    currency = "GBP";
  }

  return { price, compareAtPrice: null, currency };
}

function extractBreadcrumb($: cheerio.CheerioAPI): { category: string; subcategory: string | null; gender: string } {
  const breadcrumbs = $(".breadcrumb a, .breadcrumbs a, nav[aria-label='breadcrumb'] a, .c-breadcrumb a")
    .map((_, el) => cleanText($(el).text()))
    .get()
    .filter((t) => t && t !== "Coach" && t !== "Home");

  let category = "Bags";
  let subcategory: string | null = null;
  let gender = "Unisex";

  if (breadcrumbs.length >= 1) {
    const last = breadcrumbs[breadcrumbs.length - 1].toLowerCase();
    if (last.includes("bag")) category = "Bags";
    else if (last.includes("shoe") || last.includes("footwear")) category = "Shoes";
    else if (last.includes("wallet") || last.includes("card")) category = "Wallets";
    else if (last.includes("accessor")) category = "Accessories";
    else if (last.includes("ready") || last.includes("wear") || last.includes("clothing")) category = "Ready-to-Wear";
    else category = breadcrumbs[breadcrumbs.length - 1];
  }

  if (breadcrumbs.length >= 2) {
    const secondLast = breadcrumbs[breadcrumbs.length - 2].toLowerCase();
    if (secondLast.includes("shoulder")) subcategory = "Shoulder Bags";
    else if (secondLast.includes("crossbody")) subcategory = "Crossbody Bags";
    else if (secondLast.includes("tote")) subcategory = "Totes";
    else if (secondLast.includes("satchel")) subcategory = "Satchels";
    else if (secondLast.includes("hobo")) subcategory = "Hobo Bags";
    else if (secondLast.includes("clutch")) subcategory = "Clutch Bags";
    else if (secondLast.includes("backpack")) subcategory = "Backpacks";
    else subcategory = breadcrumbs[breadcrumbs.length - 2];
  }

  const genderCrumb = breadcrumbs.find((b) => /^(women|men|unisex)$/i.test(b));
  if (genderCrumb) gender = genderCrumb.charAt(0).toUpperCase() + genderCrumb.slice(1).toLowerCase();

  return { category, subcategory, gender };
}

function extractImages($: cheerio.CheerioAPI): string[] {
  const images: string[] = [];

  $(".product-gallery img, .product-images img, .c-product-gallery img, [data-testid='product-image']")
    .each((_, el) => {
      const src = $(el).attr("src") || $(el).attr("data-src") || $(el).attr("data-zoom-src");
      if (src && src.includes("scene7.com")) images.push(src);
    });

  if (images.length === 0) {
    $("img[src*='scene7.com']").each((_, el) => {
      const src = $(el).attr("src");
      if (src && !src.includes("swatch") && !src.includes("thumbnail")) images.push(src);
    });
  }

  return [...new Set(images)].slice(0, 20);
}

function extractDescription($: cheerio.CheerioAPI): string | null {
  const selectors = [
    ".product-description",
    ".c-product-description",
    "[data-testid='product-description']",
    ".editor-notes",
    ".product-details .description",
  ];

  for (const sel of selectors) {
    const text = cleanText($(sel).first().text());
    if (text && text.length > 20) return text;
  }
  return null;
}

function extractSku($: cheerio.CheerioAPI): string | null {
  const styleNumberSelectors = [
    "[data-testid='style-number']",
    ".style-number",
    ".product-style-number",
    "dt:contains('Style Number') + dd",
    "dt:contains('Style') + dd",
  ];

  for (const sel of styleNumberSelectors) {
    const text = cleanText($(sel).first().text());
    if (text && /^[A-Z]\d{4}/.test(text)) return text;
  }

  const allText = $("body").text();
  const styleMatch = allText.match(/Style Number\s*[:\-]?\s*([A-Z]\d{4})/i);
  if (styleMatch) return styleMatch[1];

  return null;
}

function extractColorVariant($: cheerio.CheerioAPI): string | null {
  const colorSelectors = [
    "[data-testid='color-name']",
    ".color-name",
    ".selected-color",
    ".c-product-color .selected",
  ];

  for (const sel of colorSelectors) {
    const text = cleanText($(sel).first().text());
    if (text) return text;
  }

  const colorMatch = $("body").text().match(/COLOR\s*[:\-]?\s*([A-Za-z\/]+)/i);
  if (colorMatch) return cleanText(colorMatch[1]);

  return null;
}

function extractIsNew($: cheerio.CheerioAPI): boolean {
  const newBadges = $(".badge:contains('New'), .badge:contains('NEW'), .c-badge:contains('New'), [data-testid='new-badge']");
  return newBadges.length > 0;
}

function extractIsFeatured($: cheerio.CheerioAPI): boolean {
  const featuredBadges = $(".badge:contains('Bestseller'), .badge:contains('BESTSELLER'), .c-badge:contains('Bestseller'), [data-testid='bestseller-badge']");
  return featuredBadges.length > 0;
}

export function parseProductPage(html: string, sourceUrl: string): ScrapedProduct {
  const $ = cheerio.load(html);

  const name = cleanText($("h1.product-name, h1.c-product-name, [data-testid='product-name'], h1").first().text());
  const sku = extractSku($) || deriveSkuFromUrl(sourceUrl);
  const { price, compareAtPrice, currency } = extractPrice($("body").text());
  const { category, subcategory, gender } = extractBreadcrumb($);
  const images = extractImages($);
  const description = extractDescription($);
  const colorVariant = extractColorVariant($);
  const isNew = extractIsNew($);
  const isFeatured = extractIsFeatured($);

  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${sku.toLowerCase()}`;

  return {
    sku,
    name,
    price,
    compareAtPrice,
    currency,
    category,
    subcategory,
    gender,
    collection: inferCollection(name, category),
    images,
    description,
    slug,
    colorVariant,
    isNew,
    isFeatured,
    sourceUrl,
    scrapedAt: new Date(),
  };
}

function deriveSkuFromUrl(url: string): string {
  const match = url.match(/\/products\/[^/]+\/([A-Z]\d{4}-[A-Z0-9%]+)\.html/i);
  if (match) return match[1].replace(/%2F/g, "/");
  return `UNKNOWN-${Date.now()}`;
}

function inferCollection(name: string, category: string): string | null {
  const collections = ["Tabby", "Willow", "Studio", "Cargo", "Heritage", "Brooklyn", "Jet", "Barrel", "Waverly", "Ergo", "Teri", "City", "Rowan", "Nolita", "Mercury", "Slim", "Turnlock"];
  for (const c of collections) {
    if (name.toLowerCase().includes(c.toLowerCase())) return c;
  }
  return category === "Bags" ? "Core" : null;
}

export function parseProductListPage(html: string): { urls: string[]; totalProducts: number } {
  const $ = cheerio.load(html);
  const urls: string[] = [];

  $("a[href*='/products/']").each((_, el) => {
    const href = $(el).attr("href");
    if (href && href.includes("/products/") && href.endsWith(".html")) {
      urls.push(href.startsWith("http") ? href : `https://world.coach.com${href}`);
    }
  });

  const totalText = $(".product-count, .c-product-count, [data-testid='product-count']").first().text();
  const totalMatch = totalText.match(/(\d+)\s*Products?/i);
  const totalProducts = totalMatch ? parseInt(totalMatch[1], 10) : urls.length;

  return { urls: [...new Set(urls)], totalProducts };
}