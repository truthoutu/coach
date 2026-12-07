import "server-only";
import type { Prisma } from "@prisma/client";
import { hasDatabase, prisma } from "@/lib/prisma";
import { notifyEmail } from "@/lib/push/messaging";

type Connection = Pick<Prisma.TransactionClient, "$queryRaw" | "$executeRaw">;
type Role = "CUSTOMER" | "ADMIN";
type Message = { id: string; senderRole: Role; body: string; createdAt: Date };

// The previous checkout installed this table. Some newer installations only
// have Order and OrderItem. Detect it without altering an existing database.
export async function hasOrderMessages(db: Connection = prisma) {
  if (!hasDatabase()) return false;
  const [row] = await db.$queryRaw<{ available: boolean }[]>`SELECT to_regclass('"OrderMessage"') IS NOT NULL AS available`;
  return row.available;
}

export async function appendOrderMessage(db: Connection, orderId: string, role: Role, body: string) {
  await db.$executeRaw`INSERT INTO "OrderMessage"
    ("id", "orderId", "senderRole", "body", "readByAdmin", "readByCustomer", "createdAt", "updatedAt")
    VALUES (${crypto.randomUUID()}, ${orderId}, ${role}::"SenderRole", ${body}, ${role === "ADMIN"}, ${role === "CUSTOMER"}, NOW(), NOW())`;
}

/**
 * Tells the customer's browsers that staff replied.
 *
 * Only an `ADMIN` message notifies — a customer's own message must not buzz
 * their own phone. Delivery goes through `notifyEmail` (the browsers linked to
 * the order address), never a broadcast. It never fails the request: the reply
 * is already stored, and a customer who reloads the tracker can still read it.
 */
async function pushReply(number: string, email: string, body: string): Promise<void> {
  try {
    await notifyEmail(email, {
      title: "Update from COACH customer care",
      body: body.length > 140 ? `${body.slice(0, 137)}…` : body,
      url: `/checkout?order=${encodeURIComponent(number)}`,
      tag: `order:${number}:reply`,
      kind: "TRANSACTIONAL",
    });
  } catch (error) {
    console.error("[push] order reply notification failed", number, error);
  }
}

export async function orderConversation(request: Request, number: string, role: Role) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await hasOrderMessages())) return Response.json({ available: false }, { headers });
  const order = await prisma.order.findUnique({
    where: { number },
    select: { id: true, status: true, email: true },
  });
  if (!order) return Response.json({ error: "Order unavailable." }, { status: 404, headers });
  if (request.method === "POST") {
    const input = await request.json().catch(() => null);
    const body = typeof input?.body === "string" ? input.body.trim() : "";
    if (!body || body.length > 1000) return Response.json({ error: "Enter a message of up to 1,000 characters." }, { status: 400, headers });
    await appendOrderMessage(prisma, order.id, role, body);
    if (role === "ADMIN") await pushReply(number, order.email, body);
  }
  const messages = await prisma.$queryRaw<Message[]>`SELECT "id", "senderRole", "body", "createdAt" FROM "OrderMessage"
    WHERE "orderId" = ${order.id} ORDER BY "createdAt", "id"`;
  const last = messages.at(-1);
  if (last) {
    if (role === "ADMIN") {
      await prisma.$executeRaw`UPDATE "OrderMessage" SET "readByAdmin" = true WHERE "orderId" = ${order.id} AND NOT "readByAdmin" AND "createdAt" <= ${last.createdAt}`;
    } else {
      await prisma.$executeRaw`UPDATE "OrderMessage" SET "readByCustomer" = true WHERE "orderId" = ${order.id} AND NOT "readByCustomer" AND "createdAt" <= ${last.createdAt}`;
    }
  }
  return Response.json({ available: true, messages, status: order.status }, { headers });
}
