import sharp from "sharp";

const files = [
  "e:/coach-main/_Coach polished pebble leather lana shoulder bag 23_ + FREE SHIPPING.jpg",
  "e:/coach-main/COACH Borough Leather Bowling Bag available at #Nordstrom.jpg",
  "e:/coach-main/chocolate brown coach purse \u{1F629} (1).jpg",
];

for (const f of files) {
  const { data, info } = await sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  const px = (x, y) => {
    const i = (y * w + x) * c;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const corners = { tl: px(1, 1), tr: px(w - 2, 1), bl: px(1, h - 2), br: px(w - 2, h - 2) };

  // border sampling
  let minL = 255, maxL = 0, maxSat = 0, n = 0;
  const samples = [];
  for (let x = 0; x < w; x += 3) {
    for (const y of [0, 1, 2, h - 3, h - 2, h - 1]) {
      const [r, g, b] = px(x, y);
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      minL = Math.min(minL, mx); maxL = Math.max(maxL, mx);
      maxSat = Math.max(maxSat, mx === 0 ? 0 : (mx - mn) / mx);
      samples.push((r + g + b) / 3); n++;
    }
  }
  samples.sort((a, b) => a - b);
  const med = samples[Math.floor(samples.length / 2)];

  // how much of the frame is within tolerance of the median border luma
  let near = 0;
  for (let i = 0; i < w * h; i++) {
    const r = data[i * c], g = data[i * c + 1], b = data[i * c + 2];
    if (Math.abs((r + g + b) / 3 - med) < 10) near++;
  }

  console.log(`\n=== ${f.split("/").pop()}`);
  console.log(`  size ${w}x${h} ch=${c}`);
  console.log(`  corners tl=${corners.tl} tr=${corners.tr} bl=${corners.bl} br=${corners.br}`);
  console.log(`  border luma min=${minL} max=${maxL} median=${med.toFixed(1)} maxSat=${maxSat.toFixed(3)}`);
  console.log(`  pixels within +-10 luma of median: ${(near / (w * h) * 100).toFixed(1)}%`);
}
