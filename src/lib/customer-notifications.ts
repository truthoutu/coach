import { notifyEmail } from "@/lib/push/messaging";

/**
 * Customer push for manual order updates.
 * Best effort: the order thread remains the source of truth even if push fails.
 *
 * `tag` decides whether a new notification replaces an existing one. Callers
 * that already emit a status push for the same event must pass the same tag, or
 * the customer receives two buzzes for one thing. When omitted, a unique tag is
 * generated — correct for standalone messages (a payment note), wrong for
 * anything that shadows a status change.
 */
export async function notifyCustomer(
  email: string,
  number: string,
  title: string,
  body: string,
  options: { tag?: string } = {},
): Promise<void> {
  try {
    await notifyEmail(email, {
      title,
      body: body.length > 140 ? `${body.slice(0, 137)}…` : body,
      url: `/checkout?order=${encodeURIComponent(number)}`,
      tag: options.tag ?? `order:${number}:${Date.now()}`,
      kind: "TRANSACTIONAL",
    });
  } catch (error) {
    console.error("[push] customer order update failed", number, error);
  }
}
