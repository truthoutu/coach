import { PrismaClient } from "@prisma/client";
import { OrderStatus } from "@prisma/client";

export type OrderTransition = {
  from: OrderStatus;
  to: OrderStatus;
  allowed: boolean;
  reason?: string;
};

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): OrderTransition {
  const allowed = ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
  return {
    from,
    to,
    allowed,
    reason: allowed ? undefined : `Invalid transition from ${from} to ${to}`,
  };
}

export async function transitionOrderStatus(
  prisma: PrismaClient,
  orderId: string,
  newStatus: OrderStatus,
  actor: string = "system"
): Promise<{ success: boolean; error?: string }> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { success: false, error: "Order not found" };

  const transition = canTransition(order.status, newStatus);
  if (!transition.allowed) return { success: false, error: transition.reason };

  await prisma.order.update({
    where: { id: orderId },
    data: { status: newStatus, updatedAt: new Date() },
  });

  console.log(`[OrderOpsBot] Order ${order.number}: ${order.status} -> ${newStatus} (by ${actor})`);
  return { success: true };
}

export async function autoConfirmBitcoinOrder(prisma: PrismaClient, orderId: string): Promise<{ success: boolean; error?: string }> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { success: false, error: "Order not found" };

  if (order.paymentMethod !== "BITCOIN") {
    return { success: false, error: "Order is not a Bitcoin payment" };
  }

  if (order.status !== "PENDING_PAYMENT") {
    return { success: false, error: `Order is not in PENDING_PAYMENT status (current: ${order.status})` };
  }

  return transitionOrderStatus(prisma, orderId, "CONFIRMED", "system");
}

export async function cancelStaleOrder(prisma: PrismaClient, orderId: string): Promise<{ success: boolean; error?: string }> {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) return { success: false, error: "Order not found" };

  if (order.status !== "PENDING_PAYMENT") {
    return { success: false, error: `Order is not in PENDING_PAYMENT status (current: ${order.status})` };
  }

  const result = await transitionOrderStatus(prisma, orderId, "CANCELLED", "system");
  if (!result.success) return result;

  for (const item of order.items) {
    if (item.productId) {
      await prisma.product.update({
        where: { id: item.productId },
        data: { inventory: { increment: item.quantity } },
      });
    }
  }

  return { success: true };
}

export async function processZelleChimePayment(prisma: PrismaClient, orderId: string, verifiedBy: string): Promise<{ success: boolean; error?: string }> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { success: false, error: "Order not found" };

  if (!["ZELLE", "CHIME"].includes(order.paymentMethod)) {
    return { success: false, error: "Order is not a Zelle/Chime payment" };
  }

  return transitionOrderStatus(prisma, orderId, "CONFIRMED", `admin:${verifiedBy}`);
}