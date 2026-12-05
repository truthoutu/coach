import { PrismaClient } from "@prisma/client";
import { OrderOpsBotOptions, OrderOpsBotResult, StaleOrder } from "./types";
import { verifyBitcoinPayment } from "./bitcoin";
import { autoConfirmBitcoinOrder, cancelStaleOrder } from "./state-machine";
import { createVerificationRequest, getAllPendingVerifications } from "./zelle-chime";

const prisma = new PrismaClient();

export async function runOrderOpsBot(options: OrderOpsBotOptions = {}): Promise<OrderOpsBotResult> {
  const dryRun = options.dryRun !== false;
  const staleHours = options.staleHours || 72;

  console.log(`[OrderOpsBot] Starting order ops run (dryRun: ${dryRun}, staleHours: ${staleHours})`);

  const result: OrderOpsBotResult = {
    staleOrdersChecked: 0,
    remindersSent: 0,
    bitcoinVerified: 0,
    zelleChimePrompted: 0,
    autoCancelled: 0,
    errors: [],
    dryRun,
  };

  try {
    console.log("[OrderOpsBot] Checking for stale orders...");
    const staleOrders = await getStaleOrdersWithDetails(prisma, staleHours);
    result.staleOrdersChecked = staleOrders.length;
    console.log(`[OrderOpsBot] Found ${staleOrders.length} stale orders`);

    for (const order of staleOrders) {
      try {
        if (order.paymentMethod === "BITCOIN" && order.bitcoinAddress) {
          console.log(`[OrderOpsBot] Verifying Bitcoin payment for order ${order.number}...`);
          const verification = await verifyBitcoinPayment(order.bitcoinAddress, order.total, order.createdAt);

          if (verification.verified) {
            console.log(`[OrderOpsBot] Bitcoin verified for order ${order.number}: ${verification.txId}`);
            if (!dryRun) {
              await autoConfirmBitcoinOrder(prisma, order.id);
            }
            result.bitcoinVerified++;
          } else {
            console.log(`[OrderOpsBot] Bitcoin not verified for order ${order.number}: ${verification.error}`);
          }
        } else if (["ZELLE", "CHIME"].includes(order.paymentMethod)) {
          console.log(`[OrderOpsBot] Creating manual verification request for ${order.paymentMethod} order ${order.number}`);
          createVerificationRequest(order);
          result.zelleChimePrompted++;
        } else {
          console.log(`[OrderOpsBot] Sending reminder for order ${order.number}`);
          result.remindersSent++;
        }
      } catch (error) {
        const errorMsg = `Order ${order.number}: ${error instanceof Error ? error.message : String(error)}`;
        result.errors.push(errorMsg);
        console.error(`[OrderOpsBot] Error processing order ${order.number}:`, error);
      }
    }

    console.log("[OrderOpsBot] Processing auto-cancellations...");
    const staleForCancellation = staleOrders.filter((o) => (Date.now() - o.createdAt.getTime()) / (1000 * 60 * 60) >= 72);
    for (const order of staleForCancellation) {
      if (!dryRun) {
        await cancelStaleOrder(prisma, order.id);
      }
      result.autoCancelled++;
    }

    const pendingVerifications = getAllPendingVerifications();
    console.log(`[OrderOpsBot] Pending manual verifications: ${pendingVerifications.length}`);

    console.log("[OrderOpsBot] Complete");
    return result;
  } finally {
    await prisma.$disconnect();
  }
}

async function getStaleOrdersWithDetails(prisma: PrismaClient, maxHours: number): Promise<StaleOrder[]> {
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