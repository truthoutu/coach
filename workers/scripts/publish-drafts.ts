/**
 * Publish every DRAFT product that has stock.
 *
 * `writer` writes `status: "DRAFT"` on purpose, so a bad parse never reaches the
 * storefront on its own. Normally a human flips that in `/admin` — but when the
 * deployed `/admin` is an older build that has no publish controls, this is the
 * way to make imported rows visible without a deploy.
 *
 *   cd workers
 *   DB_CONNECTION_LIMIT=1 npx tsx scripts/publish-drafts.ts
 *
 * `DB_CONNECTION_LIMIT=1` matters if the writer loops are running: each process
 * holds its own Prisma pool against Neon's direct endpoint, and a diagnostic
 * script does not need more than one connection.
 */
import { db } from "../lib/db.js";

const before = await db.product.count({ where: { status: "DRAFT" } });
const published = await db.product.updateMany({
  where: { status: "DRAFT", inventory: { gt: 0 } },
  data: { status: "ACTIVE" },
});
const left = await db.product.count({ where: { status: "DRAFT" } });
const active = await db.product.count({ where: { status: "ACTIVE" } });

console.log(
  `drafts before: ${before}, published now: ${published.count}, ` +
    `drafts left (no stock): ${left}, ACTIVE total: ${active}`,
);

await db.$disconnect();
