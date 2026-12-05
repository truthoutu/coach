import { PrismaClient } from "@prisma/client";
import { StaleOrder } from "./types";

export interface ManualVerificationRequest {
  orderId: string;
  orderNumber: string;
  paymentMethod: "ZELLE" | "CHIME";
  customerEmail: string;
  amount: number;
  currency: string;
  requestedAt: Date;
  status: "pending" | "verified" | "rejected";
  verifiedBy?: string;
  verifiedAt?: Date;
  notes?: string;
}

const manualVerifications = new Map<string, ManualVerificationRequest>();

export function createVerificationRequest(order: StaleOrder): ManualVerificationRequest {
  const request: ManualVerificationRequest = {
    orderId: order.id,
    orderNumber: order.number,
    paymentMethod: order.paymentMethod as "ZELLE" | "CHIME",
    customerEmail: order.email,
    amount: order.total,
    currency: order.currency,
    requestedAt: new Date(),
    status: "pending",
  };

  manualVerifications.set(order.id, request);
  return request;
}

export function getVerificationRequest(orderId: string): ManualVerificationRequest | undefined {
  return manualVerifications.get(orderId);
}

export function getAllPendingVerifications(): ManualVerificationRequest[] {
  return Array.from(manualVerifications.values()).filter((v) => v.status === "pending");
}

export function approveVerification(orderId: string, verifiedBy: string, notes?: string): ManualVerificationRequest | null {
  const request = manualVerifications.get(orderId);
  if (!request || request.status !== "pending") return null;

  request.status = "verified";
  request.verifiedBy = verifiedBy;
  request.verifiedAt = new Date();
  request.notes = notes;
  return request;
}

export function rejectVerification(orderId: string, verifiedBy: string, notes?: string): ManualVerificationRequest | null {
  const request = manualVerifications.get(orderId);
  if (!request || request.status !== "pending") return null;

  request.status = "rejected";
  request.verifiedBy = verifiedBy;
  request.verifiedAt = new Date();
  request.notes = notes;
  return request;
}

export async function processManualVerification(
  prisma: PrismaClient,
  orderId: string,
  verifiedBy: string
): Promise<{ success: boolean; error?: string }> {
  const request = manualVerifications.get(orderId);
  if (!request || request.status !== "verified") {
    return { success: false, error: "No approved verification request found" };
  }

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { success: false, error: "Order not found" };

  if (order.status !== "PENDING_PAYMENT") {
    return { success: false, error: `Order is not in PENDING_PAYMENT status (current: ${order.status})` };
  }

  await prisma.order.update({
    where: { id: orderId },
    data: { status: "CONFIRMED", updatedAt: new Date() },
  });

  console.log(`[OrderOpsBot] Manual verification approved for order ${order.number} by ${verifiedBy}`);
  return { success: true };
}