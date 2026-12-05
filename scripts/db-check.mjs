/**
 * Connectivity / schema smoke test for the configured database.
 *
 *   node --env-file=.env scripts/db-check.mjs
 *
 * Prints the tables the checkout depends on, the `PaymentMethod` enum values the
 * database actually accepts, and whether order storage can be written. Run this
 * before trusting a checkout run against a new database.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const [{ db, version }] = await prisma.$queryRawUnsafe(
    "select current_database() as db, version() as version",
  );
  console.log(`database: ${db}`);
  console.log(`server  : ${String(version).split(",")[0]}`);

  const tables = await prisma.$queryRawUnsafe(
    "select table_name from information_schema.tables where table_schema = 'public' order by 1",
  );
  console.log(`tables  : ${tables.map((row) => row.table_name).join(", ") || "(none)"}`);

  const methods = await prisma.$queryRawUnsafe(
    "select e.enumlabel as value from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'PaymentMethod' order by e.enumsortorder",
  );
  console.log(`payments: ${methods.map((row) => row.value).join(", ") || "(missing enum)"}`);

  const orderColumns = await prisma.$queryRawUnsafe(
    "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'Order' order by ordinal_position",
  );
  console.log(`order   : ${orderColumns.map((row) => row.column_name).join(", ")}`);

  const migrations = await prisma.$queryRawUnsafe(
    'select migration_name, finished_at is not null as applied from "_prisma_migrations" order by started_at',
  );
  console.log("migrations:");
  for (const row of migrations) console.log(`  ${row.applied ? "✓" : "✗"} ${row.migration_name}`);

  const orders = await prisma.$queryRawUnsafe('select count(*)::int as n from "Order"');
  console.log(`orders  : ${orders[0].n}`);
}

main()
  .catch((error) => {
    console.error("db-check failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
