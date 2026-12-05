/**
 * Preprocesses the uploaded Coach packshots for the homepage "Shop Now" showcase.
 * These are editorial images, not catalogue SKUs: nothing here is registered as
 * a product, priced, or exposed through /api/products.
 *
 * The source photos are studio packshots on a dead-flat backdrop (pure white on
 * two of them, #f7f7f7 on the third). Painted onto a #efefef sheet they would
 * read as three light rectangles, so this script:
 *
 *   1. keys the backdrop out — flood fill from the frame border (outer
 *      backdrop) *plus* connected-component removal for backdrop that is fully
 *      enclosed by the bag (the hole inside the strap loop). A plain border
 *      flood fill would leave a white blob there.
 *   2. defringes the cut edge by dilating transparency into light pixels only,
 *      so JPEG ringing disappears without eating dark leather.
 *   3. feathers the alpha and un-premultiplies the edge colour against the real
 *      backdrop colour, which is what removes the pale halo.
 *   4. normalises every bag onto one canvas (900x1200, 3:4) with an identical
 *      scale and an identical bottom edge, so the four tiles line up on a single
 *      baseline inside the grid.
 *
 * Output: transparent WebP in public/showcase (promotional assets for the static
 * merchandising band — deliberately outside the catalogue image namespace) plus
 * a contact sheet in _preview/.
 *
 * Usage: node scripts/preprocess-product-images.mjs
 */
import sharp from "sharp";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC_DIR = path.resolve(ROOT, "..");
const OUT_DIR = path.join(ROOT, "public", "showcase");
const PREVIEW_DIR = path.resolve(ROOT, "..", "_preview");

/** Shared geometry — every bag lands on this canvas, bottom-aligned. */
const CANVAS = { width: 900, height: 1200 };
const MAX_SUBJECT = { width: 720, height: 840 };
const TARGET_AREA = 400_000; // px² of subject bbox — equal visual mass per bag
const BASELINE = 1120; // y of the bottom edge of every bag
const TOL = 14; // per-channel tolerance for "this pixel is backdrop"
const MIN_ENCLOSED_AREA = 600; // px — bigger than any stitch run, smaller than a strap hole
const SPECK_MAX = 300; // px — anything smaller is JPEG noise, never a bag

const JOBS = [
  {
    src: path.join(SRC_DIR, "_Coach polished pebble leather lana shoulder bag 23_ + FREE SHIPPING.jpg"),
    out: "coach-lana-shoulder-bag-23-chocolate.webp",
    label: "Lana Shoulder Bag 23",
  },
  {
    src: path.join(SRC_DIR, "COACH Borough Leather Bowling Bag available at #Nordstrom.jpg"),
    out: "coach-borough-bowling-bag-chocolate.webp",
    label: "Borough Bowling Bag",
  },
  {
    src: path.join(SRC_DIR, "chocolate brown coach purse \u{1F629} (1).jpg"),
    out: "coach-chocolate-brown-shoulder-bag.webp",
    label: "Chocolate Flap Bag",
  },
];

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
const luma = (r, g, b) => (r * 299 + g * 587 + b * 114) / 1000;

/** Removes the flat backdrop and returns RGBA pixels with a keyed alpha channel. */
function keyBackdrop(data, width, height, channels) {
  const n = width * height;
  const px = (i) => {
    const o = i * channels;
    return [data[o], data[o + 1], data[o + 2]];
  };

  // Backdrop colour = mean of the four corner pixels (the frame is flat).
  const corners = [px(0), px(width - 1), px((height - 1) * width), px(n - 1)];
  const bg = [0, 1, 2].map((c) =>
    Math.round(corners.reduce((sum, p) => sum + p[c], 0) / corners.length),
  );

  const isBackdrop = (i) => {
    const o = i * channels;
    return (
      Math.abs(data[o] - bg[0]) <= TOL &&
      Math.abs(data[o + 1] - bg[1]) <= TOL &&
      Math.abs(data[o + 2] - bg[2]) <= TOL
    );
  };

  const keyed = new Uint8Array(n); // 1 = transparent
  const stack = new Int32Array(n);
  let sp = 0;

  // Pass 1 — outer backdrop, flood filled from the border.
  const seed = (i) => {
    if (!keyed[i] && isBackdrop(i)) {
      keyed[i] = 1;
      stack[sp++] = i;
    }
  };
  for (let x = 0; x < width; x++) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }
  while (sp > 0) {
    const i = stack[--sp];
    const x = i % width;
    const y = (i - x) / width;
    if (x > 0) seed(i - 1);
    if (x < width - 1) seed(i + 1);
    if (y > 0) seed(i - width);
    if (y < height - 1) seed(i + width);
  }

  // Pass 2 — backdrop fully enclosed by the bag (strap loop / handle hole).
  const seen = new Uint8Array(n);
  const region = new Int32Array(n);
  let removedEnclosed = 0;

  for (let start = 0; start < n; start++) {
    if (keyed[start] || seen[start] || !isBackdrop(start)) continue;

    // Label the component.
    let rp = 0;
    let size = 0;
    seen[start] = 1;
    region[rp++] = start;
    while (rp > 0) {
      const i = region[--rp];
      size++;
      const x = i % width;
      const y = (i - x) / width;
      const visit = (j) => {
        if (!keyed[j] && !seen[j] && isBackdrop(j)) {
          seen[j] = 1;
          region[rp++] = j;
        }
      };
      if (x > 0) visit(i - 1);
      if (x < width - 1) visit(i + 1);
      if (y > 0) visit(i - width);
      if (y < height - 1) visit(i + width);
    }

    // Drop it only when it is large enough to be backdrop, never a stitch run.
    if (size >= MIN_ENCLOSED_AREA) {
      let cp = 0;
      keyed[start] = 1;
      region[cp++] = start;
      while (cp > 0) {
        const i = region[--cp];
        const x = i % width;
        const y = (i - x) / width;
        const take = (j) => {
          if (!keyed[j] && seen[j] && isBackdrop(j)) {
            keyed[j] = 1;
            region[cp++] = j;
          }
        };
        if (x > 0) take(i - 1);
        if (x < width - 1) take(i + 1);
        if (y > 0) take(i - width);
        if (y < height - 1) take(i + width);
      }
      removedEnclosed += size;
    }
  }

  // Pass 3 — eat the light fringe left by JPEG compression (light pixels only,
  // so dark leather edges are untouched).
  const eaten = keyed.slice();
  let specksDropped = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (keyed[i]) continue;
      const [r, g, b] = px(i);
      if (luma(r, g, b) <= 200) continue;
      const touches =
        (x > 0 && keyed[i - 1]) ||
        (x < width - 1 && keyed[i + 1]) ||
        (y > 0 && keyed[i - width]) ||
        (y < height - 1 && keyed[i + width]);
      if (touches) eaten[i] = 1;
    }
  }

  // Pass 3b — drop isolated specks (JPEG edge noise) so they cannot inflate the
  // bounding box and therefore shrink the bag when it is normalised.
  {
    const visited = new Uint8Array(n);
    const comp = new Int32Array(n);
    for (let start = 0; start < n; start++) {
      if (eaten[start] || visited[start]) continue;

      let cp = 0;
      let size = 0;
      visited[start] = 1;
      comp[cp++] = start;
      while (cp > 0) {
        const i = comp[--cp];
        size++;
        const x = i % width;
        const y = (i - x) / width;
        const visit = (j) => {
          if (!eaten[j] && !visited[j]) {
            visited[j] = 1;
            comp[cp++] = j;
          }
        };
        if (x > 0) visit(i - 1);
        if (x < width - 1) visit(i + 1);
        if (y > 0) visit(i - width);
        if (y < height - 1) visit(i + width);
      }

      if (size >= SPECK_MAX) continue;

      let dp = 0;
      eaten[start] = 1;
      comp[dp++] = start;
      while (dp > 0) {
        const i = comp[--dp];
        const x = i % width;
        const y = (i - x) / width;
        const take = (j) => {
          if (!eaten[j] && visited[j]) {
            eaten[j] = 1;
            comp[dp++] = j;
          }
        };
        if (x > 0) take(i - 1);
        if (x < width - 1) take(i + 1);
        if (y > 0) take(i - width);
        if (y < height - 1) take(i + width);
      }
      specksDropped++;
    }
  }

  // Pass 4 — feather with a separable [1,2,1]/4 kernel (no stair-cased edge).
  const hard = Uint8Array.from(eaten, (v) => (v ? 0 : 255));
  const rows = new Float32Array(n);
  const soft = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const l = x > 0 ? hard[i - 1] : hard[i];
      const r = x < width - 1 ? hard[i + 1] : hard[i];
      rows[i] = (l + 2 * hard[i] + r) / 4;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const u = y > 0 ? rows[i - width] : rows[i];
      const d = y < height - 1 ? rows[i + width] : rows[i];
      soft[i] = (u + 2 * rows[i] + d) / 4;
    }
  }

  // Pass 5 — un-premultiply the soft edge against the real backdrop colour.
  const rgba = Buffer.alloc(n * 4);
  let minX = width, minY = height, maxX = -1, maxY = -1;

  for (let i = 0; i < n; i++) {
    const a = Math.round(soft[i]);
    const o = i * channels;
    let r = data[o], g = data[o + 1], b = data[o + 2];

    if (a > 0 && a < 255) {
      const wa = a / 255;
      const wb = 1 - wa;
      r = clamp255((r - bg[0] * wb) / wa);
      g = clamp255((g - bg[1] * wb) / wa);
      b = clamp255((b - bg[2] * wb) / wa);
    }

    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = a;

    if (a > 8) {
      const x = i % width;
      const y = (i - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < minX || maxY < minY) throw new Error("backdrop key removed the entire image");

  return {
    rgba,
    bg,
    bbox: { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 },
    removedEnclosed,
    specksDropped,
  };
}

/** Trims to the subject, scales it onto the shared canvas, returns the buffer. */
async function normalise(rgba, width, height, bbox) {
  // Equal visual mass: scale so every subject bbox covers TARGET_AREA, then cap
  // so nothing can crowd the negative space of the tile.
  const scale = Math.min(
    Math.sqrt(TARGET_AREA / (bbox.width * bbox.height)),
    MAX_SUBJECT.width / bbox.width,
    MAX_SUBJECT.height / bbox.height,
  );
  const target = {
    width: Math.round(bbox.width * scale),
    height: Math.round(bbox.height * scale),
  };

  const trimmed = await sharp(rgba, { raw: { width, height, channels: 4 } })
    .extract(bbox)
    .resize({ ...target, fit: "inside", kernel: "lanczos3" })
    .png()
    .toBuffer({ resolveWithObject: true });

  const left = Math.round((CANVAS.width - trimmed.info.width) / 2);
  const top = BASELINE - trimmed.info.height;

  const canvas = await sharp({
    create: {
      width: CANVAS.width,
      height: CANVAS.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: trimmed.data, left, top }])
    .png()
    .toBuffer();

  return {
    canvas,
    placed: { left, top, width: trimmed.info.width, height: trimmed.info.height },
  };
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(PREVIEW_DIR, { recursive: true });

  const results = [];

  for (const job of JOBS) {
    const { data, info } = await sharp(job.src)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const keyed = keyBackdrop(data, info.width, info.height, info.channels);
    const { canvas, placed } = await normalise(
      keyed.rgba,
      info.width,
      info.height,
      keyed.bbox,
    );

    const dest = path.join(OUT_DIR, job.out);
    await sharp(canvas)
      .toFormat("webp", { quality: 92, alphaQuality: 100, effort: 6 })
      .toFile(dest);

    const written = await stat(dest);
    results.push({ ...job, dest, canvas, placed, keyed });

    console.log(
      `${job.out}\n` +
        `  source        ${info.width}x${info.height}  backdrop rgb(${keyed.bg.join(",")})\n` +
        `  enclosed key  ${keyed.removedEnclosed} px   specks dropped ${keyed.specksDropped}\n` +
        `  subject bbox  ${keyed.bbox.width}x${keyed.bbox.height} @ ${keyed.bbox.left},${keyed.bbox.top}\n` +
        `  placed        ${placed.width}x${placed.height} @ ${placed.left},${placed.top} (baseline ${BASELINE})\n` +
        `  file          ${(written.size / 1024).toFixed(1)} KB\n`,
    );
  }

  // Contact sheet — the four tiles exactly as the band lays them out.
  const TILE = { width: 300, height: 400 };
  const order = [0, 1, 2, 0]; // slot 4 temporarily repeats the Lana bag

  const composites = await Promise.all(
    order.map(async (idx, slot) => ({
      input: await sharp(results[idx].canvas)
        .resize({ width: TILE.width, height: TILE.height, fit: "contain", position: "bottom" })
        .png()
        .toBuffer(),
      left: slot * TILE.width,
      top: 0,
    })),
  );

  const sheetPath = path.join(PREVIEW_DIR, "band-preview-1200.png");
  await sharp({
    create: {
      width: TILE.width * order.length,
      height: TILE.height,
      channels: 3,
      background: "#efefef",
    },
  })
    .composite(composites)
    .png()
    .toFile(sheetPath);

  console.log(`contact sheet  ${sheetPath}`);
}

await main();
