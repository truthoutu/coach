import { StaleOrder, STALE_THRESHOLDS } from "./types";

interface ReminderTemplate {
  subject: string;
  body: string;
}

const REMINDER_TEMPLATES: Record<number, ReminderTemplate> = {
  [STALE_THRESHOLDS.REMINDER_1]: {
    subject: "Complete your Coach order #{{orderNumber}}",
    body: `Hi {{customerName}},

Your order #{{orderNumber}} for {{total}} {{currency}} is still awaiting payment via {{paymentMethod}}.

Please complete your payment within the next 24 hours to secure your items.

If you've already paid, please reply to this email with your transaction details.

Thanks,
The Coach Team`,
  },
  [STALE_THRESHOLDS.REMINDER_2]: {
    subject: "URGENT: Payment needed for order #{{orderNumber}}",
    body: `Hi {{customerName}},

This is an urgent reminder about your order #{{orderNumber}} for {{total}} {{currency}}.

Your payment via {{paymentMethod}} has not been received yet. This order will be cancelled in 24 hours if payment is not completed.

Please make your payment now or contact us if you need assistance.

Thanks,
The Coach Team`,
  },
  [STALE_THRESHOLDS.REMINDER_3]: {
    subject: "FINAL NOTICE: Order #{{orderNumber}} will be cancelled",
    body: `Hi {{customerName}},

This is your final notice regarding order #{{orderNumber}} for {{total}} {{currency}}.

Your payment via {{paymentMethod}} is still outstanding. This order will be automatically cancelled in 24 hours and your items will be released back to inventory.

To save your order, please complete payment immediately.

Thanks,
The Coach Team`,
  },
};

export function generateReminderEmail(order: StaleOrder, reminderLevel: number): { subject: string; body: string } {
  const template = REMINDER_TEMPLATES[reminderLevel] || REMINDER_TEMPLATES[STALE_THRESHOLDS.REMINDER_1];

  const subject = template.subject
    .replace("{{orderNumber}}", order.number)
    .replace("{{customerName}}", order.customerName);

  const body = template.body
    .replace("{{orderNumber}}", order.number)
    .replace("{{customerName}}", order.customerName)
    .replace("{{total}}", order.total.toFixed(2))
    .replace("{{currency}}", order.currency)
    .replace("{{paymentMethod}}", order.paymentMethod);

  return { subject, body };
}

export async function sendReminderEmail(order: StaleOrder, reminderLevel: number): Promise<boolean> {
  const email = generateReminderEmail(order, reminderLevel);
  console.log(`[OrderOpsBot] Sending reminder (level ${reminderLevel}) to ${order.email}: ${email.subject}`);
  return true;
}

export async function createAdminTask(order: StaleOrder, action: "verify-payment" | "cancel-order"): Promise<void> {
  console.log(`[OrderOpsBot] Admin task created: ${action} for order ${order.number} (${order.paymentMethod})`);
}

export function determineReminderLevel(hoursSinceCreated: number): number | null {
  if (hoursSinceCreated >= STALE_THRESHOLDS.REMINDER_3) return STALE_THRESHOLDS.REMINDER_3;
  if (hoursSinceCreated >= STALE_THRESHOLDS.REMINDER_2) return STALE_THRESHOLDS.REMINDER_2;
  if (hoursSinceCreated >= STALE_THRESHOLDS.REMINDER_1) return STALE_THRESHOLDS.REMINDER_1;
  return null;
}