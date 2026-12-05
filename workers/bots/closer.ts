import { db } from "../lib/db.js";
import { boot, logger } from "../lib/log.js";
import { env, killed } from "../lib/env.js";
import { isMain } from "../lib/limit.js";

// Before anything else: if this module dies on import, the AgentRun row it
// leaves behind is the only evidence that the bot ever started.
boot("closer");

/**
 * Closer — turns traffic into money.
 *
 * Three loops, one mailer:
 *   1. cart ladder      1h / 24h / 72h  (CartLead.stage is the cursor)
 *   2. price-drop       PriceWatch → last PriceSnapshot under threshold
 *   3. review request   7 days after a DELIVERED order, no Review row yet
 *
 * Nothing here guesses: a send only advances the cursor when the ESP accepted
 * it, so a Resend outage costs a retry, not a customer.
 */

type Log = ReturnType<typeof logger>;

const LADDER = [
  { hours: 1, subject: "Still thinking about it?", line: "Your bag is still in your cart — we hold stock for 48 hours." },
  { hours: 24, subject: "Someone else is looking at this bag", line: "Stock is moving. Want us to keep it aside for you?" },
  { hours: 72, subject: "Last call on your cart", line: "We're releasing held stock tonight. Here's your cart back." },
];

type Item = { name?: string; price?: number; url?: string };

async function mailer(): Promise<((to: string, subject: string, html: string) => Promise<boolean>) | null> {
  if (!env.resendKey) return null;
  const { Resend } = await import("resend");
  const client = new Resend(env.resendKey);
  return async (to, subject, html) => {
    try {
      await client.emails.send({ from: env.mailFrom, to, subject, html });
      return true;
    } catch (error) {
      console.error("send failed", to, (error as Error).message);
      return false;
    }
  };
}

async function runCartLadder(send: (to: string, subject: string, html: string) => Promise<boolean>, log: Log) {
  const leads = await db.cartLead.findMany({
    where: { recovered: false, stage: { lt: LADDER.length } },
    take: 150,
    orderBy: { updatedAt: "asc" },
  });

  for (const lead of leads) {
    const step = LADDER[lead.stage];
    const dueAt = lead.updatedAt.getTime() + step.hours * 3_600_000;
    if (Date.now() < dueAt) continue;

    const items = (Array.isArray(lead.items) ? lead.items : []) as Item[];
    const rows = items
      .map((item) => `<li>${item.name ?? "Item"} — ${Number(item.price ?? 0).toFixed(2)}</li>`)
      .join("");

    const ok = await send(
      lead.email,
      step.subject,
      `<p>${step.line}</p><ul>${rows}</ul><p><a href="${env.publicBase}/cart">Back to your cart</a></p>`,
    );
    if (!ok) continue;

    await db.cartLead.update({
      where: { id: lead.id },
      data: { stage: lead.stage + 1 },
    });
    log.counters.updated += 1;
  }
}

async function runPriceDrops(send: (to: string, subject: string, html: string) => Promise<boolean>, log: Log) {
  const watches = await db.priceWatch.findMany({ where: { notified: false }, take: 200 });

  for (const watch of watches) {
    const snapshot = await db.priceSnapshot.findFirst({
      where: { productId: watch.productId },
      orderBy: { at: "desc" },
    });
    if (!snapshot) continue;
    if (Number(snapshot.price) > Number(watch.threshold)) continue;

    const product = await db.product.findUnique({ where: { id: watch.productId } });
    if (!product) continue;

    const ok = await send(
      watch.email,
      `${product.name} dropped to ${Number(product.price).toFixed(2)}`,
      `<p>It hit your target price.</p><p><a href="${env.publicBase}/bag/${product.slug}">Buy it now</a></p>`,
    );
    if (!ok) continue;

    await db.priceWatch.update({ where: { id: watch.id }, data: { notified: true } });
    log.counters.updated += 1;
  }
}

/**
 * Delivered orders older than 7 days that have no review for the product.
 * Raw SQL because the join spans Order → OrderItem → Product → Review and the
 * ORM version of this is unreadable.
 */
async function runReviewRequests(send: (to: string, subject: string, html: string) => Promise<boolean>, log: Log) {
  let rows: { orderId: string; email: string; productId: string; productName: string; productSlug: string }[];

  try {
    rows = await db.$queryRaw`
      SELECT o.id AS "orderId", o.email, p.id AS "productId", p.name AS "productName", p.slug AS "productSlug"
      FROM "Order" o
      JOIN "OrderItem" oi ON oi."orderId" = o.id
      JOIN "Product" p ON p.id = oi."productId"
      LEFT JOIN "Review" r ON r."productId" = p.id
      WHERE o.status = 'DELIVERED'
        AND o."createdAt" < now() - interval '7 days'
        AND r.id IS NULL
      LIMIT 50`;
  } catch (error) {
    // Wrong table/column names land here; the other two loops still ran.
    log.warn("order join failed — check Order/OrderItem column names", (error as Error).message);
    return;
  }

  for (const row of rows) {
    const ok = await send(
      row.email,
      `How's the ${row.productName}?`,
      `<p>Two taps, and it helps the next buyer decide: <a href="${env.publicBase}/bag/${row.productSlug}#reviews">rate the ${row.productName}</a></p>`,
    );
    if (ok) log.counters.updated += 1;
  }
}

export async function runCloser() {
  const log = logger("closer");
  await log.start();

  try {
    if (killed()) {
      log.warn("kill switch on");
      return;
    }

    const send = await mailer();
    if (!send) {
      log.warn("RESEND_API_KEY not set — nothing sent, cursors left untouched");
      return;
    }

    await runCartLadder(send, log);
    await runPriceDrops(send, log);
    await runReviewRequests(send, log);

    log.info("closer done", { updated: log.counters.updated });
  } catch (error) {
    log.error("closer crashed", (error as Error).message);
    throw error;
  } finally {
    await log.finish();
  }
}

if (isMain()) {
  runCloser()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
