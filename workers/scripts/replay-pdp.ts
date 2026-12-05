/**
 * Replay a saved PDP through the parser.
 *
 *   npx tsx scripts/replay-pdp.ts ../_j3.body "https://www.coach.com/products/<slug>/1635.html"
 *
 * Exists because the two bugs that cost the most time here were both invisible
 * in production logs: the extractor was reading a carousel `ProductGroup`
 * instead of the page's single `Product`, and the image list held one URL
 * instead of two. Both are plain functions over a string, so they can be
 * checked against a real page without a network, a database or a queue.
 */
import { readFileSync } from "node:fs";
import { assertBody } from "../lib/fetch.js";
import { parseProductHtml } from "../lib/parse.js";
import { rehostImage } from "../lib/cloudinary.js";

const [file, url] = process.argv.slice(2);
if (!file || !url) {
  console.error("usage: tsx scripts/replay-pdp.ts <saved.html> <product-url>");
  process.exit(2);
}

const html = readFileSync(file, "utf8");

// Step 1 — the guard every bot's body has to survive before parsing.
try {
  assertBody(url, html, "product");
  console.log(`guard       ok (${html.length} bytes)`);
} catch (error) {
  console.error(`guard       REJECTED: ${(error as Error).message}`);
  process.exit(1);
}

// Step 2 — how many blocks claim to be a product vs. how many really are.
const blocks = [...html.matchAll(/"@type"\s*:\s*"([A-Za-z]+)"/g)].map((match) => match[1]);
const tally = blocks.reduce<Record<string, number>>((acc, type) => {
  acc[type] = (acc[type] ?? 0) + 1;
  return acc;
}, {});
console.log("json-ld     ", JSON.stringify(tally));

// Step 3 — the extraction itself.
const product = parseProductHtml(html, url);
if (!product) {
  console.error("parse       no sellable product (no Product block, or no price)");
  process.exit(1);
}

console.log("name        ", product.name);
console.log("sku         ", product.sku);
console.log("color       ", product.color);
console.log("category    ", product.category);
console.log("retail      ", product.price);
console.log("images      ", product.images.length);
for (const image of product.images) console.log("  raw       ", image);
for (const image of product.images) console.log("  rehosted  ", rehostImage(image));
console.log("description ", `${product.description.split(/\s+/).slice(0, 20).join(" ")} …`);
