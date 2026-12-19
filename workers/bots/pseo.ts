import { db } from "../lib/db.js";
import { boot, logger } from "../lib/log.js";
import { env, killed, LIVE_STATUS } from "../lib/env.js";
import { isMain, startOfToday } from "../lib/limit.js";
import { slugify } from "../lib/slug.js";

// Before anything else: if this module dies on import, the AgentRun row it
// leaves behind is the only evidence that the bot ever started.
boot("pseo");

/**
 * PSEO — the Index Sniper. Generates the long-tail surface area.
 *
 * One row in `LandingPage` = one indexable page. The renderer is a catch-all
 * route (/c/[slug], /compare/[pair]), so a new page costs zero deploys; the
 * only real limit is how many URLs Google will accept as "not thin" in a day,
 * which is why everything is budgeted by MAX_NEW_PER_DAY.
 *
 * Page families, in the order they earn traffic:
 *   1. colour            coach bags in black
 *   2. collection        coach tabby
 *   3. collection+colour coach tabby in black
 *   4. collection+size   coach tabby 26
 *   5. price band        coach bags under 200
 *   6. category hub      coach totes
 *   7. size guide        coach tabby size guide
 *   8. comparison        coach tabby 26 vs coach brooklyn 28
 *
 * Page shape note: the keyword lives in the slug (`coach-tabby-black`), not in
 * a nested path. Google ranks the words in the URL, not the number of slashes,
 * and one URL per page keeps canonical / sitemap / IndexNow trivially correct.
 */

const COLORS = [
  "black", "brown", "tan", "white", "chalk", "pink", "green", "blue", "red",
  "cream", "navy", "grey", "gray", "beige", "gold", "silver", "burgundy",
];

const BANDS = [100, 150, 200, 250, 300, 400, 500, 750];

/** Words that describe a shape, not a model — never a collection name. */
const GENERIC = new Set([
  "coach", "the", "mini", "small", "large", "medium", "bag", "bags", "shoulder",
  "tote", "crossbody", "hobo", "satchel", "backpack", "wallet", "wristlet",
  "camera", "swing", "new", "sale", "leather", "signature", "canvas",
]);

type Row = {
  id: string;
  name: string;
  price: unknown;
  category: string;
  collection: string | null;
  sku: string | null;
};

type PageType = "COLLECTION" | "PRICE_BAND" | "GUIDE" | "COMPARE";

type TextBlock = { heading: string; text: string };

type Job = {
  slug: string;
  type: PageType;
  title: string;
  metaTitle: string;
  metaDesc: string;
  intro: string;
  keyword: string;
  productIds: string[];
  textBlocks?: TextBlock[];
};

type Log = ReturnType<typeof logger>;

function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

/** `product.collection` when the scraper captured it, else the model word. */
function collectionOf(row: Row): string | null {
  const direct = row.collection?.trim();
  if (direct && direct.length >= 3) return titleCase(direct);

  const words = row.name
    .replace(/[^a-zA-Z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  for (const word of words) {
    const lower = word.toLowerCase();
    if (GENERIC.has(lower)) continue;
    if (lower.length < 3) continue;
    return titleCase(word);
  }
  return null;
}

/** Coach encodes the size in the name: Tabby 26, Brooklyn 28, Lana 23. */
function sizeOf(name: string): number | null {
  const match = name.match(/\b(\d{2})\b/);
  if (!match) return null;
  const size = Number(match[1]);
  return size >= 15 && size <= 45 ? size : null;
}

function colorOf(name: string): string | null {
  const lower = name.toLowerCase();
  return COLORS.find((candidate) => lower.includes(candidate)) ?? null;
}

function money(value: unknown, currency = "USD"): string {
  return `${Number(value).toFixed(0)} ${currency}`;
}

function cheapest(list: Row[]): Row {
  return [...list].sort((a, b) => Number(a.price) - Number(b.price))[0];
}

function dearest(list: Row[]): Row {
  return [...list].sort((a, b) => Number(b.price) - Number(a.price))[0];
}


/** Every page family this run can build, in priority order. */
function buildJobs(rows: Row[]): Job[] {
  const jobs: Job[] = [];
  const seen = new Set<string>();
  const push = (job: Job) => {
    if (!job.slug || seen.has(job.slug)) return;
    seen.add(job.slug);
    jobs.push(job);
  };

  const byColor = new Map<string, Row[]>();
  const byCollection = new Map<string, Row[]>();

  for (const row of rows) {
    const color = colorOf(row.name);
    if (color) {
      if (!byColor.has(color)) byColor.set(color, []);
      byColor.get(color)!.push(row);
    }
    const collection = collectionOf(row);
    if (collection) {
      if (!byCollection.has(collection)) byCollection.set(collection, []);
      byCollection.get(collection)!.push(row);
    }
  }

  // 1. Colour hubs: "coach bags in black".
  for (const [color, list] of [...byColor].sort((a, b) => b[1].length - a[1].length)) {
    if (list.length < 3) continue; // under three results reads as thin
    const label = titleCase(color);
    push({
      slug: `coach-bags-${color}`,
      type: "COLLECTION",
      title: `Coach Bags in ${label}`,
      metaTitle: `Coach ${label} Bags — ${list.length} Styles | World Coach`.slice(0, 62),
      metaDesc: `Shop ${list.length} authentic Coach bags in ${color}. Tracked worldwide shipping in 6–12 days, 30-day returns.`.slice(0, 158),
      intro: `Every ${color} Coach bag in stock right now, with real photographs and exact measurements on each listing.`,
      keyword: `coach ${color} bag`,
      productIds: list.slice(0, 12).map((row) => row.id),
      textBlocks: [
        {
          heading: `What is in this ${color} edit`,
          text: `These ${list.length} pieces are the ${color} Coach bags we can ship today. Each listing shows the live price and the exact colourway, so you can tell two similar shades apart before you order. Stock changes as pieces sell, and this page is refreshed from the catalogue rather than written by hand.`,
        },
        {
          heading: `Price range`,
          text: `The least expensive piece here is ${money(cheapest(list).price)} and the most expensive is ${money(dearest(list).price)}. Every order ships tracked and insured, and returns stay open for 30 days from delivery.`,
        },
      ],
    });
  }

  // 2 & 3. Collection hubs, then collection × colour.
  for (const [collection, list] of [...byCollection].sort((a, b) => b[1].length - a[1].length)) {
    const collectionSlug = slugify(collection);
    if (!collectionSlug) continue;

    if (list.length >= 3) {
      push({
        slug: `coach-${collectionSlug}`,
        type: "COLLECTION",
        title: `Coach ${collection} Bags`,
        metaTitle: `Coach ${collection} — ${list.length} Styles | World Coach`.slice(0, 62),
        metaDesc: `Every Coach ${collection} style we carry, from ${money(cheapest(list).price)}. Tracked worldwide shipping and 30-day returns.`.slice(0, 158),
        intro: `The full Coach ${collection} line as it stands today, newest first. Prices and stock update as the catalogue syncs.`,
        keyword: `coach ${collection.toLowerCase()} bag`,
        productIds: list.slice(0, 12).map((row) => row.id),
        textBlocks: [
          {
            heading: `About the ${collection} line`,
            text: `The ${collection} is one of the styles people search for most. We currently hold ${list.length} of them, starting at ${money(cheapest(list).price)}. The photographs on each listing are the actual pieces in stock, not catalogue artwork, so what you see is what ships.`,
          },
          {
            heading: `Buying with confidence`,
            text: `Every piece is checked before it leaves us, packed with its original dust bag where one was supplied, and sent tracked and insured. If it is not right, the 30-day return window starts when the parcel arrives, not when you order.`,
          },
        ],
      });
    }

    const collectionColors = new Map<string, Row[]>();
    for (const row of list) {
      const color = colorOf(row.name);
      if (!color) continue;
      if (!collectionColors.has(color)) collectionColors.set(color, []);
      collectionColors.get(color)!.push(row);
    }

    for (const [color, colorList] of collectionColors) {
      if (colorList.length < 2) continue;
      push({
        slug: `coach-${collectionSlug}-${color}`,
        type: "COLLECTION",
        title: `Coach ${collection} in ${titleCase(color)}`,
        metaTitle: `Coach ${collection} in ${titleCase(color)} | World Coach`.slice(0, 62),
        metaDesc: `${colorList.length} Coach ${collection} bags in ${color}, from ${money(cheapest(colorList).price)}. Worldwide tracked shipping, 30-day returns.`.slice(0, 158),
        intro: `The ${color} versions of the Coach ${collection} we currently have, photographed as they are and priced in full.`,
        keyword: `coach ${collection.toLowerCase()} ${color}`,
        productIds: colorList.slice(0, 12).map((row) => row.id),
        textBlocks: [
          {
            heading: `${titleCase(color)} ${collection} in stock`,
            text: `This is the ${color} part of the ${collection} line: ${colorList.length} pieces available now, from ${money(cheapest(colorList).price)}. Coach shades can look similar in different light, so each listing carries its own photographs and the colourway name from the label.`,
          },
        ],
      });
    }

    // 4. Collection × size: "coach tabby 26".
    const collectionSizes = new Map<number, Row[]>();
    for (const row of list) {
      const size = sizeOf(row.name);
      if (!size) continue;
      if (!collectionSizes.has(size)) collectionSizes.set(size, []);
      collectionSizes.get(size)!.push(row);
    }

    for (const [size, sizeList] of [...collectionSizes].sort((a, b) => a[0] - b[0])) {
      if (sizeList.length < 2) continue;
      push({
        slug: `coach-${collectionSlug}-${size}`,
        type: "COLLECTION",
        title: `Coach ${collection} ${size}`,
        metaTitle: `Coach ${collection} ${size} — ${sizeList.length} Styles | World Coach`.slice(0, 62),
        metaDesc: `Shop the Coach ${collection} ${size} in every colour we stock, from ${money(cheapest(sizeList).price)}. Tracked worldwide shipping.`.slice(0, 158),
        intro: `The ${size}-size Coach ${collection}. If you have been weighing the ${size} against the other sizes in the line, these are the exact units we can ship today.`,
        keyword: `coach ${collection.toLowerCase()} ${size}`,
        productIds: sizeList.slice(0, 12).map((row) => row.id),
        textBlocks: [
          {
            heading: `The ${collection} ${size}, explained`,
            text: `In the Coach ${collection} line, ${size} is the size marker printed in the model name. We have ${sizeList.length} versions in that size at the moment, priced from ${money(cheapest(sizeList).price)}. A ${size} in one Coach line does not measure the same as a ${size} in another, so the dimensions belong to the individual listing.`,
          },
        ],
      });
    }
  }

  // 5. Price bands — the highest-converting pSEO shape there is.
  for (const band of BANDS) {
    const list = rows
      .filter((row) => Number(row.price) <= band)
      .sort((a, b) => Number(a.price) - Number(b.price));
    if (list.length < 3) continue;
    push({
      slug: `coach-bags-under-${band}`,
      type: "PRICE_BAND",
      title: `Coach Bags Under ${band} Dollars`,
      metaTitle: `Coach Bags Under ${band} | World Coach`.slice(0, 62),
      metaDesc: `${list.length} authentic Coach bags under ${band} USD, all with tracked worldwide shipping and 30-day returns.`.slice(0, 158),
      intro: `The whole range that lands under ${band} dollars, cheapest first. Prices move with the catalogue, so this list re-sorts itself.`,
      keyword: `coach bag under ${band}`,
      productIds: list.slice(0, 12).map((row) => row.id),
      textBlocks: [
        {
          heading: `How this under-${band} list is built`,
          text: `Everything on this page is currently priced at ${money(band)} or less. There are ${list.length} pieces in that range right now, ordered from the lowest price upward. The figures come straight from the catalogue, so a price drop can move a piece into this list without anyone editing the page.`,
        },
        {
          heading: `What the price includes`,
          text: `The price shown on each listing is the price you pay for the piece. Delivery is tracked and insured, and returns are open for 30 days from delivery. If a colourway sells out it drops off the list automatically.`,
        },
      ],
    });
  }

  // 6. Category hubs, one per category that actually has stock.
  const byCategory = new Map<string, Row[]>();
  for (const row of rows) {
    if (!byCategory.has(row.category)) byCategory.set(row.category, []);
    byCategory.get(row.category)!.push(row);
  }

  for (const [category, list] of byCategory) {
    if (list.length < 3) continue;
    const categorySlug = slugify(category);
    if (!categorySlug) continue;
    push({
      slug: `coach-${categorySlug}`,
      type: "COLLECTION",
      title: `Coach ${titleCase(category)}`,
      metaTitle: `Coach ${titleCase(category)} — ${list.length} Styles | World Coach`.slice(0, 62),
      metaDesc: `Browse ${list.length} authentic Coach ${category.toLowerCase()}, from ${money(cheapest(list).price)}. Tracked worldwide shipping, 30-day returns.`.slice(0, 158),
      intro: `The current Coach ${category.toLowerCase()} range, newest first.`,
      keyword: `coach ${category.toLowerCase()}`,
      productIds: list.slice(0, 12).map((row) => row.id),
    });
  }

  return jobs;
}

/**
 * Guides and comparisons — the pages that answer a question instead of
 * listing stock. Both are built from real rows, so they cannot go stale in a
 * way the catalogue does not already reveal.
 */
function buildExtraJobs(rows: Row[]): Job[] {
  const jobs: Job[] = [];
  const byCollection = new Map<string, Row[]>();

  for (const row of rows) {
    const collection = collectionOf(row);
    if (!collection) continue;
    if (!byCollection.has(collection)) byCollection.set(collection, []);
    byCollection.get(collection)!.push(row);
  }

  for (const [collection, list] of byCollection) {
    const collectionSlug = slugify(collection);
    if (!collectionSlug) continue;

    // 7. Size guide — "coach tabby size guide".
    const sizes = new Map<number, Row[]>();
    for (const row of list) {
      const size = sizeOf(row.name);
      if (!size) continue;
      if (!sizes.has(size)) sizes.set(size, []);
      sizes.get(size)!.push(row);
    }

    if (sizes.size >= 2) {
      const ordered = [...sizes].sort((a, b) => a[0] - b[0]);
      const smallest = ordered[0];
      const largest = ordered[ordered.length - 1];
      const sizeList = ordered.map(([size]) => size).join(", ");
      const smallRow = cheapest(smallest[1]);
      const largeRow = dearest(largest[1]);

      jobs.push({
        slug: `coach-${collectionSlug}-size-guide`,
        type: "GUIDE",
        title: `Coach ${collection} Size Guide`,
        metaTitle: `Coach ${collection} Size Guide — Every Size | World Coach`.slice(0, 62),
        metaDesc: `Every Coach ${collection} size we stock (${sizeList}), with today's price for each and tracked worldwide shipping.`.slice(0, 158),
        intro: `Coach numbers the ${collection} line by size. These are the sizes in our stock today, with the exact price of each.`,
        keyword: `coach ${collection.toLowerCase()} size guide`,
        productIds: list.slice(0, 8).map((row) => row.id),
        textBlocks: [
          {
            heading: "Which sizes exist",
            text: `In current stock the Coach ${collection} comes in ${sizeList}. The number in the name is the size marker Coach uses for that silhouette, so ${smallest[0]} is the smallest version in this list and ${largest[0]} is the largest. Sizes are not interchangeable across models — a ${largest[0]} in one line is not a ${largest[0]} in another.`,
          },
          {
            heading: "What each size costs",
            text: `The smallest, ${smallRow.name}, is ${money(smallRow.price)}. The largest, ${largeRow.name}, is ${money(largeRow.price)}. Everything between sits between those two prices, and the live figure is on each listing rather than baked into this page.`,
          },
          {
            heading: "Choosing between them",
            text: `Take the smaller size if the bag is for evenings and carries a phone, cardholder and keys. Take the larger one if it is the bag you leave the house with every day. Both ship tracked, and returns stay open for 30 days, so the wrong call costs a return label rather than the purchase.`,
          },
        ],
      });
    }

    // 8. Comparison — "coach tabby 26 vs coach brooklyn 28" lives here only
    // when both styles belong to the same line; cross-line pairs are added by
    // the price ordering below so every collection gets exactly one.
    const comparable = [...list]
      .filter((row) => Boolean(row.sku))
      .sort((a, b) => Number(a.price) - Number(b.price));

    if (comparable.length >= 2) {
      const left = comparable[0];
      const right = comparable[1];
      const short = (row: Row) =>
        slugify(row.name.replace(/coach/gi, "")).slice(0, 26) || slugify(row.sku ?? "") || row.id;
      const leftShort = short(left);
      const rightShort = short(right);

      if (leftShort !== rightShort) {
        jobs.push({
          slug: slugify(`coach ${leftShort} vs ${rightShort}`).slice(0, 70),
          type: "COMPARE",
          title: `Coach ${left.name} vs Coach ${right.name}`.slice(0, 70),
          metaTitle: `Coach ${left.name} vs ${right.name} | World Coach`.slice(0, 62),
          metaDesc: `${left.name} at ${money(left.price)} versus ${right.name} at ${money(right.price)} — what actually differs, side by side.`.slice(0, 158),
          intro: `Two Coach styles people weigh against each other. The table below is generated from the live catalogue, so the prices are the ones you will be charged.`,
          keyword: `coach ${leftShort.replace(/-/g, " ")} vs ${rightShort.replace(/-/g, " ")}`,
          productIds: [left.id, right.id],
          textBlocks: [
            {
              heading: "How to decide",
              text: `The ${left.name} is ${money(left.price)} and the ${right.name} is ${money(right.price)} — a difference of ${money(Math.abs(Number(left.price) - Number(right.price)))}. If size is the deciding factor, check the size marking row: Coach encodes it in the model name. If stock is the deciding factor, only one of the two may be shippable today.`,
            },
          ],
        });
      }
    }
  }

  return jobs;
}


/**
 * Writes pages under a daily budget.
 *
 * Only genuinely new slugs consume the budget; existing pages are refreshed so
 * prices and stock inside the copy cannot drift. That is what keeps the daily
 * number honest — 150 *new* URLs a day, not 150 writes.
 */
async function writePages(jobs: Job[], budget: number, log: Log) {
  if (jobs.length === 0) {
    log.info("no jobs to write");
    return;
  }

  const existing = await db.landingPage.findMany({
    where: { slug: { in: jobs.map((job) => job.slug) } },
    select: { slug: true },
  });
  const existingSlugs = new Set(existing.map((row: { slug: string }) => row.slug));

  const fresh = jobs.filter((job) => !existingSlugs.has(job.slug));
  const stale = jobs.filter((job) => existingSlugs.has(job.slug));

  const toCreate = fresh.slice(0, budget);
  const toRefresh = stale.slice(0, 150);

  let created = 0;
  let updated = 0;

  for (const job of [...toCreate, ...toRefresh]) {
    const blocks = [
      ...job.productIds.map((productId) => ({ kind: "product", productId })),
      ...(job.textBlocks ?? []).map((block) => ({
        kind: "text",
        heading: block.heading,
        text: block.text,
      })),
    ];

    await db.landingPage.upsert({
      where: { slug: job.slug },
      create: {
        slug: job.slug,
        type: job.type,
        title: job.title,
        metaTitle: job.metaTitle,
        metaDesc: job.metaDesc,
        intro: job.intro,
        blocks,
        status: "LIVE",
      },
      update: {
        title: job.title,
        metaTitle: job.metaTitle,
        metaDesc: job.metaDesc,
        intro: job.intro,
        blocks,
        status: "LIVE",
      },
    });

    // Record the intent so the search-console join has something to land on.
    await db.keywordTarget
      .upsert({
        where: { phrase: job.keyword },
        create: { phrase: job.keyword, pageSlug: job.slug },
        update: { pageSlug: job.slug },
      })
      .catch(() => undefined);

    if (existingSlugs.has(job.slug)) updated += 1;
    else created += 1;
  }

  log.counters.created = created;
  log.counters.updated = updated;
  log.info("pages written", {
    created,
    updated,
    freshAvailable: fresh.length,
    budget,
  });
}

export async function runPseo() {
  const log = logger("pseo");
  await log.start();

  try {
    if (killed()) {
      log.warn("kill switch on");
      return;
    }

    const builtToday = await db.landingPage.count({
      where: { createdAt: { gte: startOfToday() } },
    });
    const budget = Math.max(0, env.maxNewPerDay - builtToday);
    // Do NOT return when the new-page budget is exhausted: existing pages must
    // still be refreshed or their prices and stock drift out of date forever.
    // writePages handles a zero budget by creating nothing and refreshing
    // existing rows, which is exactly what a no-new-page day needs.
    if (budget === 0) {
      log.info("new-page budget exhausted — refreshing existing pages only", {
        builtToday,
        maxNewPerDay: env.maxNewPerDay,
      });
    }

    const rows = (await db.product.findMany({
      where: { status: { in: [...LIVE_STATUS] } },
      select: {
        id: true,
        name: true,
        price: true,
        category: true,
        collection: true,
        sku: true,
      },
      orderBy: { createdAt: "desc" },
      take: 800,
    })) as Row[];

    if (rows.length === 0) {
      log.info("no live products — nothing to build pages from");
      return;
    }

    // Guides/comparisons answer a question with unique copy, so they rank
    // better than another thin grid. Give them first refusal on the daily
    // budget; refreshing existing rows is independent of this ordering.
    const moneyJobs = buildJobs(rows);
    const extraJobs = buildExtraJobs(rows);
    const jobs = [...extraJobs, ...moneyJobs];
    log.info("jobs built", { jobs: jobs.length, products: rows.length });

    await writePages(jobs, budget, log);
  } catch (error) {
    log.error("pseo crashed", (error as Error).message);
    throw error;
  } finally {
    await log.finish();
  }
}

if (isMain()) {
  runPseo()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

