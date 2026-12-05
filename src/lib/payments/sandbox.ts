import "server-only";

/**
 * Local payment sandbox.
 *
 * It exists for one reason: this repository has no Stripe keys, and the checkout
 * still has to be provable end to end. It is *not* a card form — it collects
 * nothing, stores nothing about a payer, and simply records that the order was
 * (or was not) authorised so the confirmation screen can verify the result
 * through the same server API it uses for a real provider.
 *
 * Production and deployments with a Stripe key always disable the simulator.
 */
export interface SandboxSession {
  id: string;
  orderNumber: string;
  /** Amount in cents, mirroring the provider's own integer units. */
  amountTotal: number;
  currency: string;
  email: string;
  createdAt: number;
  status: "open" | "paid" | "declined";
}

const TTL_MS = 60 * 60 * 1000;

const globalForSandbox = globalThis as unknown as {
  __coachSandboxSessions?: Map<string, SandboxSession>;
};

function sessions(): Map<string, SandboxSession> {
  if (!globalForSandbox.__coachSandboxSessions) {
    globalForSandbox.__coachSandboxSessions = new Map();
  }
  const map = globalForSandbox.__coachSandboxSessions;
  const now = Date.now();
  for (const [id, session] of map) {
    if (now - session.createdAt > TTL_MS) map.delete(id);
  }
  return map;
}

/** Only a local development server without a payment provider may simulate payment. */
export function sandboxEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && !process.env.STRIPE_SECRET_KEY && process.env.ALLOW_PAYMENT_SANDBOX !== "0";
}

export function createSandboxSession(input: {
  orderNumber: string;
  email: string;
  amountTotal: number;
  currency: string;
}): SandboxSession {
  const session: SandboxSession = {
    id: "sbx_" + crypto.randomUUID(),
    orderNumber: input.orderNumber,
    email: input.email,
    amountTotal: Math.max(0, Math.round(input.amountTotal)),
    currency: input.currency,
    createdAt: Date.now(),
    status: "open",
  };
  sessions().set(session.id, session);
  return session;
}

export function getSandboxSession(id: string): SandboxSession | null {
  if (!sandboxEnabled()) return null;
  return sessions().get(id) ?? null;
}

/** Records the shopper's decision. Called by the sandbox page, never by a real payer. */
export function authoriseSandboxSession(
  id: string,
  outcome: "paid" | "declined",
): SandboxSession | null {
  const map = sessions();
  const session = map.get(id);
  if (!session) return null;
  if (session.status === "paid") return session;

  const updated: SandboxSession = { ...session, status: outcome };
  map.set(id, updated);
  return updated;
}
