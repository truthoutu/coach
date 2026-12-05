import { PrismaClient } from "@prisma/client";
import { StaleOrder, STALE_THRESHOLDS } from "./types";
import { determineReminderLevel } from "./reminders";

export async function getStaleOrders(prisma: PrismaClient, maxHours: number = STALE_THRESHOLDS.AUTO_CANCEL): Promise<StaleOrder[]> {
  const cutoff = new Date(Date.now() - maxHours * 60 * 60 * 1000);

  const orders = await prisma.order.findMany({
    where: {
      status: "PENDING_PAYMENT",
      createdAt: { lt: cutoff },
    },
    select: {
      id: true,
      number: true,
      email: true,
      customerName: true,
      total: true,
      currency: true,
      paymentMethod: true,
      createdAt: true,
      notes: true,
    },
  });

  return orders.map((order) => ({
    id: order.id,
    number: order.number,
    email: order.email,
    customerName: order.customerName,
    total: order.total.toNumber(),
    currency: order.currency,
    paymentMethod: order.paymentMethod as "BITCOIN" | "ZELLE" | "CHIME",
    createdAt: order.createdAt,
    hoursSinceCreated: (Date.now() - order.createdAt.getTime()) / (1000 * 60 * 60),
    bitcoinAddress: extractBitcoinAddress(order.notes),
    btcAmountExpected: extractBtcAmount(order.notes),
  }));
}

function extractBitcoinAddress(notes: string | null): string | undefined {
  if (!notes) return undefined;
  const match = notes.match(/bitcoin[:\s]+([13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[a-z0-9]{39,59})/i);
  return match?.[1];
}

function extractBtcAmount(notes: string | null): number | undefined {
  if (!notes) return undefined;
  const match = notes.match(/btc[:\s]+([\d.]+)/i);
  return match?.[1] ? parseFloat(match[1]) : undefined;
}

export async function processStaleOrders(
  prisma: PrismaClient,
  dryRun: boolean
): Promise<{
  checked: number;
  remindersSent: number;
  bitcoinVerified: number;
  zelleChimePrompted: number;
  autoCancelled: number;
}> {
  const staleOrders = await getStaleOrders(prisma);
  let remindersSent = 0;
  const bitcoinVerified = 0;
  let zelleChimePrompted = 0;
  let autoCancelled = 0;

  for (const order of staleOrders) {
    const reminderLevel = determineReminderLevel(order.hoursSinceCreated);

    if (order.paymentMethod === "BITCOIN" && order.bitcoinAddress) {
      // Bitcoin verification is handled separately in bitcoin.ts
      continue;
    }

    if (["ZELLE", "CHIME"].includes(order.paymentMethod)) {
      if (reminderLevel) {
        await sendPaymentReminder(order, reminderLevel, dryRun);
        remindersSent++;
      }

      if (!dryRun) {
        await createAdminTask(order, "verify-payment");
      }
      zelleChimePrompted++;
      continue;
    }

    if (reminderLevel) {
      await sendPaymentReminder(order, reminderLevel, dryRun);
      remindersSent++;
    }

    if (order.hoursSinceCreated >= STALE_THRESHOLDS.AUTO_CANCEL) {
      if (!dryRun) {
        await cancelOrder(prisma, order.id);
      }
      autoCancelled++;
    }
  }

  return {
    checked: staleOrders.length,
    remindersSent,
    bitcoinVerified,
    zelleChimePrompted,
    autoCancelled,
  };
}

async function sendPaymentReminder(order: StaleOrder, reminderLevel: number, dryRun: boolean): Promise<void> {
  console.log(`[OrderOpsBot] Would send reminder level ${reminderLevel} for order ${order.number} (dryRun: ${dryRun})`);
}

async function createAdminTask(order: StaleOrder, action: string): Promise<void> {
  console.log(`[OrderOpsBot] Admin task: ${action} for order ${order.number}`);
}

async function cancelOrder(prisma: PrismaClient, orderId: string): Promise<void> {
  console.log(`[OrderOpsBot] Auto-cancelling order ${orderId}`);
}