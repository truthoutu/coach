/**
 * Read back what the bots actually did.
 *
 *   npx tsx scripts/inspect-db.ts
 *
 * A run can exit 0 and still have written nothing, so the only trustworthy
 * verdict is the one read out of the tables afterwards.
 */
import { db } from "../lib/db.js";

const counts = {
  products: await db.product.count(),
  draft: await db.product.count({ where: { status: "DRAFT" } }),
  active: await db.product.count({ where: { status: "ACTIVE" } }),
  queueTotal: await db.scrapeQueue.count(),
  queuePending: await db.scrapeQueue.count({ where: { status: "PENDING" } }),
  queueRunning: await db.scrapeQueue.count({ where: { status: "RUNNING" } }),
  queueFailed: await db.scrapeQueue.count({ where: { status: "FAILED" } }),
  queueDone: await db.scrapeQueue.count({ where: { status: "DONE" } }),
};

console.log("counts", counts);

const queue = await db.scrapeQueue.findMany({
  orderBy: { createdAt: "desc" },
  take: 5,
  select: { sourceUrl: true, status: true, attempts: true, error: true, payload: true },
});
console.log("\nlatest queue rows");
for (const row of queue) {
  console.log(` ${row.status.padEnd(8)} a=${row.attempts} ${row.sourceUrl}`);
  console.log(`   payload ${JSON.stringify(row.payload)}${row.error ? ` error=${row.error}` : ""}`);
}

const products = await db.product.findMany({
  orderBy: { createdAt: "desc" },
  take: 5,
  select: {
    name: true,
    slug: true,
    price: true,
    compareAtPrice: true,
    status: true,
    images: true,
    sourceUrl: true,
    sourceHash: true,
  },
});
console.log("\nlatest products");
for (const row of products) {
  console.log(` ${row.status} ${row.name} — $${row.price} (was $${row.compareAtPrice ?? "?"})`);
  console.log(`   /${row.slug}  images=${row.images.length} hash=${(row.sourceHash ?? "").slice(0, 12)}`);
  console.log(`   ${row.sourceUrl}`);
}

const runs = await db.agentRun.findMany({
  orderBy: { startedAt: "desc" },
  take: 6,
  select: {
    bot: true,
    startedAt: true,
    finishedAt: true,
    created: true,
    updated: true,
    skipped: true,
    errors: true,
    notes: true,
  },
});
console.log("\nlatest agent runs");
for (const row of runs) {
  const state = row.finishedAt ? "closed" : "OPEN — imported, no run recorded";
  const tally = `created=${row.created} updated=${row.updated} skipped=${row.skipped} errors=${row.errors}`;
  console.log(` ${row.bot.padEnd(9)} ${state.padEnd(28)} ${row.startedAt.toISOString()} ${tally} ${row.notes ?? ""}`);
}

await db.$disconnect();
