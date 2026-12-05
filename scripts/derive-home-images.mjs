/**
 * Derives the homepage editorial set in public/home from the raw photography that
 * ships beside the project, so the hero and every tile in the category grid has
 * its own file at the exact aspect ratio the layout asks for.
 *
 * Why derive instead of pointing <Image> at the originals:
 *   - the grid tiles are all 3:4 and the hero is 16:9; cropping at the CDN would
 *     ship the full frame of a 1938x2571 photograph to draw a 900x1200 tile.
 *   - the six tiles must not repeat. Several source photos are near-duplicates
 *     (same bag, different crop), so the mapping is pinned here, once, and is
 *     reviewable in a diff.
 *   - a fixed source-order mapping is reproducible: re-running this script is a
 *     no-op in git, unlike hand-cropped files.
 *
 * Output: JPEG (photography, no alpha) in public/home, q82 / mozjpeg, plus a
 * contact sheet in _preview/home-candidates for visual review.
 *
 * Usage: node scripts/derive-home-images.mjs
 */
import sharp from "sharp";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
/** Raw photography lives one level above the Next.js project. */
const RAW_DIR = path.resolve(ROOT, "..", "_tmpimg");
const PUBLIC_DIR = path.join(ROOT, "public");
const OUT_DIR = path.join(PUBLIC_DIR, "home");
const PREVIEW_DIR = path.resolve(ROOT, "..", "_preview", "home-candidates");

/** Full-bleed hero: 16:9 at 1600px covers a 1600 CSS-px viewport 1:1. */
const HERO = { width: 1600, height: 900 };
/** Grid tile: 3:4 portrait, 900px wide is 2x a 3-up tile at 1440 CSS-px. */
const TILE = { width: 900, height: 1200 };

const HERO_SOURCE = path.join(PUBLIC_DIR, "hero-tabby-street.png");

/**
 * One row per tile, in grid order. `position` is passed straight to sharp's
 * cover crop, so a subject that sits high in the frame can be kept instead of
 * being sheared through the middle.
 */
const TILES = [
  {
    out: "new-arrivals.jpg",
    label: "New Arrivals",
    src: path.join(RAW_DIR, "tote.jpg"),
    position: "centre",
  },
  {
    out: "women.jpg",
    label: "Women",
    src: path.join(PUBLIC_DIR, "shoulder-bags.png"),
    position: "centre",
  },
  {
    out: "men.jpg",
    label: "Men",
    src: path.join(RAW_DIR, "backpack.jpg"),
    position: "centre",
  },
  {
    out: "shoes.jpg",
    label: "Shoes",
    src: path.join(RAW_DIR, "boot.jpg"),
    position: "centre",
  },
  {
    out: "wallets.jpg",
    label: "Wallets",
    src: path.join(RAW_DIR, "wallet.jpg"),
    position: "centre",
  },
  {
    out: "gifts.jpg",
    label: "Gifts",
    src: path.join(RAW_DIR, "derby.jpg"),
    position: "centre",
  },
];

async function crop(src, size, position) {
  return sharp(src)
    .resize({
      width: size.width,
      height: size.height,
      fit: "cover",
      position,
      kernel: "lanczos3",
      withoutEnlargement: false,
    })
    // The hero source is 1024px square, so it is upscaled to fill a 16:9 frame:
    // a light unsharp mask restores the micro-contrast the resample removes.
    .sharpen({ sigma: 0.6 })
    .toFormat("jpeg", { quality: 82, mozjpeg: true });
}

await mkdir(OUT_DIR, { recursive: true });
await mkdir(PREVIEW_DIR, { recursive: true });

// ── Hero ─────────────────────────────────────────────────────────────────────
const heroDest = path.join(OUT_DIR, "hero.jpg");
await (await crop(HERO_SOURCE, HERO, "centre")).toFile(heroDest);
const heroStat = await stat(heroDest);
console.log(`hero.jpg          ${HERO.width}x${HERO.height}  ${(heroStat.size / 1024).toFixed(0)} KB`);

// ── Tiles ────────────────────────────────────────────────────────────────────
for (const tile of TILES) {
  const dest = path.join(OUT_DIR, tile.out);
  await (await crop(tile.src, TILE, tile.position)).toFile(dest);
  const written = await stat(dest);
  console.log(
    `${tile.out.padEnd(17)} ${TILE.width}x${TILE.height}  ${(written.size / 1024).toFixed(0)} KB  ` +
      `<- ${path.basename(tile.src)}  (${tile.label})`,
  );
}

// ── Contact sheet: the six tiles and the hero exactly as the page crops them ──
const SHEET_TILE = { width: 300, height: 400 };
const sheetWidth = SHEET_TILE.width * TILES.length;
const composites = await Promise.all([
  ...TILES.map(async (tile, slot) => ({
    input: await sharp(path.join(OUT_DIR, tile.out))
      .resize({ ...SHEET_TILE, fit: "cover" })
      .toBuffer(),
    left: slot * SHEET_TILE.width,
    top: 0,
  })),
]);

const sheetPath = path.join(PREVIEW_DIR, "tiles-sheet.jpg");
await sharp({
  create: { width: sheetWidth, height: SHEET_TILE.height, channels: 3, background: "#ffffff" },
})
  .composite(composites)
  .jpeg({ quality: 84 })
  .toFile(sheetPath);

console.log(`contact sheet     ${sheetPath}`);
