/**
 * Derives the homepage holiday/campaign photography set in public/home/holiday
 * from the raw renders that ship beside the project, so every slot on the
 * reference homepage (world.coach.com) receives its own file at the exact
 * aspect ratio that slot is composed at.
 *
 * Why derive instead of pointing <Image> at the originals:
 *   - the raw renders are 2–7 MB PNGs at 3:4 or 16:9; serving them directly
 *     would ship a 2016x1136 frame to draw a 390 px phone hero.
 *   - the hero needs two different crops (16:9 desktop, 4:5 portrait mobile).
 *     The subject sits in the left third of the landscape frame, so the phone
 *     crop is anchored left instead of centred — a centred crop would saw the
 *     tote in half.
 *   - the slot→source mapping is pinned here, once, and is reviewable in a
 *     diff, so re-running the script is a no-op in git.
 *
 * Output: JPEG (photography, no alpha) in public/home/holiday, q82 / mozjpeg,
 * plus a contact sheet in _preview/home-holiday for visual review.
 *
 * Usage: node scripts/derive-holiday-images.mjs
 */
import sharp from "sharp";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
/** Raw renders live one level above the Next.js project, beside _tmpimg. */
const RAW_DIR = path.resolve(ROOT, "..", "_tmpimg", "holiday");
const PUBLIC_DIR = path.join(ROOT, "public");
const OUT_DIR = path.join(PUBLIC_DIR, "home", "holiday");
const PREVIEW_DIR = path.resolve(ROOT, "..", "_preview", "home-holiday");

/** Full-bleed desktop hero: 16:9 at 1920 px covers a 1920 CSS-px viewport 1:1. */
const HERO_DESKTOP = { width: 1920, height: 1080 };
/** Portrait phone hero: 4:5, 1080 px wide is ~2.8x a 390 CSS-px phone. */
const HERO_MOBILE = { width: 1080, height: 1350 };
/** Full-bleed editorial band ("Brighten their season") — desktop. */
const BAND = { width: 1600, height: 900 };
/**
 * Same band for phones. The reference serves a portrait crop below the tablet
 * breakpoint (`-hp3m` on their CDN), so a 16:9 strip would be a letterbox slot
 * on a handset rather than a full-bleed image.
 */
const BAND_MOBILE = { width: 900, height: 1125 };
/** Grid tile: 3:4 portrait; 900 px wide is 2x a 3-up tile at 1440 CSS-px. */
const TILE = { width: 900, height: 1200 };

const raw = (name) => path.join(RAW_DIR, `VeniceAI_${name}.png`);

/**
 * Hero. `position` is passed straight to sharp's cover crop: the tote sits in
 * the left third of the landscape frame, so the phone crop is anchored left.
 */
const HERO_SOURCE = raw("2bQrQFw6whLjjr_0");
const HERO_MOBILE_POSITION = "left";

/** Full-bleed editorial band: cognac flap bag on a round podium, gifts + pine. */
const BAND_SOURCE = raw("mBxzsyxAv9grLq_0");

/**
 * One row per tile, in the order the reference grid renders them. `position`
 * lets a subject that sits high in the frame be kept instead of being sheared
 * through the middle.
 */
const TILES = [
  { out: "tile-womens.jpg", label: "Shop Women's", src: raw("2bQrQFw6whLjjr_1"), position: "centre" },
  { out: "tile-gifts.jpg", label: "Shop Gifts", src: raw("wb_vEfXsPru7wY_1"), position: "centre" },
  { out: "tile-wallets.jpg", label: "Shop Wallets & Wristlets", src: raw("2bQrQFw6whLjjr_2"), position: "centre" },
  { out: "tile-new-arrivals.jpg", label: "Shop New Arrivals", src: raw("wb_vEfXsPru7wY_2"), position: "centre" },
  { out: "tile-mens.jpg", label: "Shop Men's", src: raw("wb_vEfXsPru7wY_0"), position: "centre" },
  { out: "tile-shoes.jpg", label: "Shop Shoes", src: raw("2bQrQFw6whLjjr_3"), position: "centre" },
  { out: "tile-shoulder-bags.jpg", label: "Shop Shoulder Bags", src: raw("PBPoVqRtRctLZ7_2"), position: "centre" },
  { out: "tile-editorial-womens.jpg", label: "Editorial — Women's", src: raw("mBxzsyxAv9grLq_1"), position: "centre" },
];

/** Product-only packshots for a "Shop Now" band, when the page wants one. */
const PACKSHOTS = [
  { out: "packshot-bowling.jpg", label: "Bowling bag", src: raw("mBxzsyxAv9grLq_2"), position: "centre" },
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
    // Some sources are narrower than the slot, so they are upscaled to fill it:
    // a light unsharp mask restores the micro-contrast the resample removes.
    .sharpen({ sigma: 0.6 })
    .toFormat("jpeg", { quality: 82, mozjpeg: true });
}

async function write(name, source, size, position) {
  const dest = path.join(OUT_DIR, name);
  await (await crop(source, size, position)).toFile(dest);
  const written = await stat(dest);
  console.log(
    `${name.padEnd(28)} ${size.width}x${size.height}  ${(written.size / 1024).toFixed(0)} KB  ` +
      `<- ${path.basename(source)}`,
  );
  return dest;
}

await mkdir(OUT_DIR, { recursive: true });
await mkdir(PREVIEW_DIR, { recursive: true });

// ── Hero: one frame, two crops ───────────────────────────────────────────────
const written = [];
written.push(await write("hero-desktop.jpg", HERO_SOURCE, HERO_DESKTOP, "centre"));
written.push(await write("hero-mobile.jpg", HERO_SOURCE, HERO_MOBILE, HERO_MOBILE_POSITION));

// ── Full-bleed editorial band ────────────────────────────────────────────────
written.push(await write("season-band.jpg", BAND_SOURCE, BAND, "centre"));
written.push(await write("season-band-mobile.jpg", BAND_SOURCE, BAND_MOBILE, "centre"));

// ── Tiles ────────────────────────────────────────────────────────────────────
for (const tile of TILES) written.push(await write(tile.out, tile.src, TILE, tile.position));

// ── Product-only packshots ───────────────────────────────────────────────────
for (const shot of PACKSHOTS) written.push(await write(shot.out, shot.src, TILE, shot.position));

// ── Contact sheet: every slot exactly as the page crops it ───────────────────
const SHEET_TILE = { width: 260, height: 340 };
const GAP = 8;
const COLUMNS = 5;
const rows = Math.ceil(written.length / COLUMNS);
const sheetWidth = COLUMNS * SHEET_TILE.width + (COLUMNS + 1) * GAP;
const sheetHeight = rows * SHEET_TILE.height + (rows + 1) * GAP;

const composites = await Promise.all(
  written.map(async (file, slot) => ({
    input: await sharp(file).resize({ ...SHEET_TILE, fit: "cover" }).toBuffer(),
    left: GAP + (slot % COLUMNS) * (SHEET_TILE.width + GAP),
    top: GAP + Math.floor(slot / COLUMNS) * (SHEET_TILE.height + GAP),
  })),
);

const sheetPath = path.join(PREVIEW_DIR, "slots-sheet.jpg");
await sharp({
  create: { width: sheetWidth, height: sheetHeight, channels: 3, background: "#ffffff" },
})
  .composite(composites)
  .jpeg({ quality: 84 })
  .toFile(sheetPath);

console.log(`\n${written.length} slots written to public/home/holiday`);
console.log(`contact sheet     ${sheetPath}`);
