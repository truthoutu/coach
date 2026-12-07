import { hasDatabase, prisma } from "@/lib/prisma";
import { broadcast } from "@/lib/push/messaging";

/**
 * New-order admin alert.
 *
 * Manual payments need a human to post details and confirm, so every placed
 * order sends a transactional push to admin devices. The send is best-effort:
 * the order is already saved and the dashboard's own new-order chime still
 * works even if push is not configured.
 */
export async function notifyAdminNewOrder(input: {
  number: string;
  customerName: string;
  amount: string;
  method: string;
}): Promise<void> {
  try {
    await broadcast(
      {
        title: "New order needs payment details",
        body: `${input.number} · ${input.customerName || "Customer"} · ${input.amount} · ${input.method}`,
        url: "/admin",
        tag: `new-order:${input.number}`,
        kind: "TRANSACTIONAL",
      },
      { topic: "admin-orders" },
    );
  } catch (error) {
    console.error("[admin] new-order push failed", input.number, error);
  }
}
