import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

function slugify(input, max = 70) {
  return input
    .toLowerCase()
    .replace(/[^\\x00-\\x7f]/g, "")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

const rows = await db.product.findMany({
  where: { status: { in: ["ACTIVE", "LIVE"] } },
  select: { id: true, name: true, price: true, images: true, currency: true },
  orderBy: { createdAt: "desc" },
  take: 200,
});

console.log("live products:", rows.length);
if (rows.length === 0) {
  const any = await db.product.findMany({ take: 3 });
  console.log("any products:", any.map((p) => ({ name: p.name, status: p.status })));
  await db.$disconnect();
  process.exit(0);
}

const colourSlug = "coach-bags-black-smoke";
const picked = rows.filter((r) => /black/i.test(r.name)).slice(0, 4);
const fallback = picked.length >= 3 ? picked : rows.slice(8, 12);

await db.landingPage.upsert({
  where: { slug: colourSlug },
  create: {
    slug: colourSlug,
    type: "COLLECTION",
    title: "Coach Bags in Black (smoke test)",
    metaTitle: "Coach Bags in Black — smoke | World Coach",
    metaDesc: "Smoke test page.",
    intro: "Smoke test page, delete after running.",
    status: "LIVE",
    blocks: [
      ...fallback.map((r) => ({ kind: "product", productId: r.id })),
      { kind: "text", heading: "How to choose", text: "Smoke text." },
    ],
  },
  update: {
    title: "Coach Bags in Black (smoke test)",
    blocks: fallback.map((r) => ({ kind: "product", productId: r.id })),
    status: "LIVE",
  },
});

const pair = [rows[0], rows[1]];
const compareSlug = slugify(`coach ${pair[0].name.replace(/coach/gi, "")} vs ${pair[1].name.replace(/coach/gi, "")}`);
await db.landingPage.upsert({
  where: { slug: compareSlug },
  create: {
    slug: compareSlug,
    type: "COMPARE",
    title: `${pair[0].name} vs ${pair[1].name}`,
    metaTitle: `${pair[0].name} vs ${pair[1].name} | World Coach`.slice(0, 62),
    metaDesc: "Smoke comparison page.",
    intro: "Smoke comparison page, delete after running.",
    status: "LIVE",
    blocks: pair.map((r) => ({ kind: "product", productId: r.id })),
  },
  update: { title: `${pair[0].name} vs ${pair[1].name}`, status: "LIVE" },
});

console.log("created collection slug:", colourSlug);
console.log("created compare slug:", compareSlug);
console.log("compare short name from route would be:", compareSlug);
await db.$disconnect();