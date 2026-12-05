/**
 * Probe one URL through `lib/fetch.ts`, i.e. through whatever egress is set.
 *
 *   npx tsx scripts/probe-fetch.ts "https://www.coach.com/products/<slug>/1635.html"
 *   npx tsx scripts/probe-fetch.ts "https://www.coach.com/sitemap_index.xml" sitemap
 *
 * Prints bytes, elapsed time and the two things that actually decide success:
 * whether JSON-LD survived, and whether we got HTML rather than Markdown.
 */
import { fetchProductHtml, fetchSitemap } from "../lib/fetch.js";

const [url, kind] = process.argv.slice(2);
if (!url) {
  console.error("usage: tsx scripts/probe-fetch.ts <url> [sitemap]");
  process.exit(2);
}

const started = Date.now();
const body = kind === "sitemap" ? await fetchSitemap(url) : await fetchProductHtml(url);
const elapsed = Date.now() - started;

console.log(`url        ${url}`);
console.log(`bytes      ${body.length}`);
console.log(`elapsed    ${elapsed}ms`);
console.log(`json-ld    ${/application\/ld\+json/i.test(body)}`);
console.log(`html       ${/<html|<body|<!doctype/i.test(body.slice(0, 4000))}`);
console.log(`markdown   ${/^ {0,3}(#{1,6} |\*\*|\[[^\]]+\]\([^)]+\))/m.test(body.slice(0, 4000))}`);
console.log(`head       ${body.slice(0, 160).replace(/\s+/g, " ")}`);
