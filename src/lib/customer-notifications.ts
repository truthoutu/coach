import { notifyEmail } from "@/lib/push/messaging";

/**
 * Customer push for manual order updates.
 * Best effort: the order thread remains the source of truth even if push fails.
 */
export async function notifyCustomer(
  email: string,
  number: string,
  title: string,
  body: string,
): Promise<void> {
  try {
    await notifyEmail(email, {
      title,
      body: body.length > 140 ? `${body.slice(0, 137)}…` : body,
      url: `/checkout?order=${encodeURIComponent(number)}`,
      tag: `order:${number}:${Date.now()}`,
      kind: "TRANSACTIONAL",
    });
  } catch (error) {
    console.error("[push] customer order update failed", number, error);
  }
}
