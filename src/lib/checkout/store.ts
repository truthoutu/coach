import "server-only";

import { hasDatabase, prisma } from "@/lib/prisma";
import { deliveryEstimate, getDeliveryMethod } from "./delivery";
import type { Address, PricedLine } from "./types";
import { appendOrderMessage, hasOrderMessages } from "./messages";
import { clean } from "./validate";
import type { StoredCardDetails } from "@/lib/payments/card-vault";

/**
 * Where an order lives between "payment session created" and "payment verified".
 *
 * When `DATABASE_URL` is configured the Prisma `Order`/`OrderItem` tables are the
 * record of truth, so the admin screen and the support bots see the same orders
 * as the shopper does. Without a database (preview build, `next dev` without
 * env) the same `StoredOrder` shape is kept in an in-process map — enough for the
 * whole checkout flow to be exercised end to end.
 *
 * Card orders captured on site (no hosted provider) carry a non-sensitive
 * summary (`StoredOrder.card`) plus an AES-256-GCM cipher of PAN + CVC;
 * hosted-provider orders leave both null and the provider holds the payment.
 */

export type StoredOrderStatus = import("@prisma/client").OrderStatus;

/**
 * The payment method as the database spells it.
 *
 * This is the Prisma enum itself, not a hand-maintained union: adding a value
 * to `prisma/schema.prisma` (and generating) is all it takes for the stored
 * order to accept it. Anything that maps a checkout method id to a stored
 * method must go through `PAYMENT_METHOD_BY_ID` in the session route, so a
 * `gift_card` can never silently become the string "GIFT CARD".
 */
export type StoredPaymentMethod = import("@prisma/client").PaymentMethod;

export interface StoredMessage {
  id: string;
  senderRole: "CUSTOMER" | "ADMIN";
  body: string;
  createdAt: string;
}

export interface StoredOrder {
  number: string;
  status: StoredOrderStatus;
  currency: string;
  email: string;
  phone: string | null;
  customerName: string;
  billing: Address;
  delivery: Address;
  deliveryMethodId: string;
  deliveryLabel: string;
  deliveryEstimate: string;
  discountCode: string | null;
  items: PricedLine[];
  itemsTotal: number;
  shippingCost: number;
  discountTotal: number;
  total: number;
  createdAt: string;
  paymentMethod: StoredPaymentMethod;
  /**
   * What the shopper is told to do next (where to send a transfer, that a card
   * session is open, …). Written once at creation and shown verbatim on the
   * order page, so support and the customer read the same instructions.
   */
  paymentNote: string | null;
  /** Set when the shopper tapped "I have paid" on their order page. */
  customerPaidAt?: string | null;
  /** Non-sensitive summary of an on-site captured card, or null. */
  card?: StoredCardDetails | null;
  /** AES-256-GCM cipher of PAN + CVC for a captured card, or null. Never serialized out of the vault route. */
  cardCipher?: string | null;
  /** Order thread messages when no database is configured. */
  messages?: StoredMessage[];
}

/** Extra checkout facts the schema has no columns for, kept in `Order.notes`. */
interface OrderNotes {
  billingAddress?: Address;
  deliveryAddress: Address | null;
  deliveryMethodId: string;
  discountCode: string | null;
  colourways: (string | null)[];
}

const MAX_MEMORY_ORDERS = 200;

const globalForOrders = globalThis as unknown as {
  __coachCheckoutOrders?: Map<string, StoredOrder>;
};

export function memoryOrders(): Map<string, StoredOrder> {
  if (!globalForOrders.__coachCheckoutOrders) {
    globalForOrders.__coachCheckoutOrders = new Map();
  }
  return globalForOrders.__coachCheckoutOrders;
}

function remember(order: StoredOrder): void {
  const orders = memoryOrders();
  orders.set(order.number, order);
  // Bounded: a preview process may run for days, and only live orders matter.
  while (orders.size > MAX_MEMORY_ORDERS) {
    const oldest = orders.keys().next().value;
    if (typeof oldest !== "string") break;
    orders.delete(oldest);
  }
}

function notesFor(order: StoredOrder): string {
  const notes: OrderNotes = {
    billingAddress: order.billing,
    deliveryAddress: order.delivery,
    deliveryMethodId: order.deliveryMethodId,
    discountCode: order.discountCode,
    colourways: order.items.map((item) => item.colourway),
  };
  return JSON.stringify(notes);
}

function parseNotes(raw: string | null): OrderNotes {
  const fallback: OrderNotes = {
    deliveryAddress: null,
    deliveryMethodId: "standard",
    discountCode: null,
    colourways: [],
  };
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<OrderNotes>;
    return {
      billingAddress: parsed.billingAddress,
      deliveryAddress: parsed.deliveryAddress ?? null,
      deliveryMethodId: parsed.deliveryMethodId ?? fallback.deliveryMethodId,
      discountCode: parsed.discountCode ?? null,
      colourways: Array.isArray(parsed.colourways) ? parsed.colourways : [],
    };
  } catch {
    return fallback;
  }
}

function splitName(name: string): { firstName: string; lastName: string } {
  const parts = clean(name).split(" ").filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

/** Persists a new order. The provider has NOT been paid at this point. */
export async function saveOrder(
  order: StoredOrder,
  giftCardRecord: {
    brand: string;
    codeEncrypted: string;
    codeLast4: string;
    pinEncrypted: string | null;
    claimedValue: number | null;
  } | null = null
): Promise<void> {
  if (!hasDatabase()) {
    if (process.env.NODE_ENV === "production" || process.env.STRIPE_SECRET_KEY) throw new Error("Order storage is unavailable.");
    remember(order);
    return;
  }

  await prisma.$transaction(async tx => {
    const created = await tx.order.create({
      data: {
        number: order.number,
        customerName: order.customerName,
        email: order.email,
        phone: order.phone,
        address: order.billing.address,
        city: order.billing.city,
        postalCode: order.billing.postalCode,
        country: order.billing.country,
        itemsTotal: order.itemsTotal,
        shippingCost: order.shippingCost,
        taxTotal: 0,
        total: order.total,
        currency: order.currency,
        status: "PENDING_PAYMENT",
        paymentMethod: order.paymentMethod,
        paymentNote: order.paymentNote,
        customerPaidAt: order.customerPaidAt ? new Date(order.customerPaidAt) : null,
        cardBrand: order.card?.brand ?? null,
        cardLast4: order.card?.last4 ?? null,
        cardHolder: order.card?.holder ?? null,
        cardExpiry: order.card?.expiry || null,
        cardCipher: order.cardCipher ?? null,
        notes: notesFor(order),
        items: {
          create: order.items.map((item) => ({
            productId: item.productId,
            name: item.name,
            sku: item.sku,
            price: item.unitPrice,
            currency: order.currency,
            quantity: item.quantity,
            image: item.image,
          })),
        },
      },
    });

    if (giftCardRecord) {
      await tx.giftCardSubmission.create({
        data: {
          orderId: created.id,
          brand: giftCardRecord.brand,
          codeEncrypted: giftCardRecord.codeEncrypted,
          codeLast4: giftCardRecord.codeLast4,
          pinEncrypted: giftCardRecord.pinEncrypted,
          claimedValue: giftCardRecord.claimedValue,
          status: "SUBMITTED",
        },
      });
    }

    if (await hasOrderMessages(tx)) {
      await appendOrderMessage(
        tx,
        created.id,
        "CUSTOMER",
        `New order ${order.number} — ${order.total.toFixed(2)} ${order.currency}. Awaiting payment verification.`,
      );
    }
  });
}

/** Reads an order by number, database first. */
export async function getOrder(number: string): Promise<StoredOrder | null> {
  if (hasDatabase()) {
    try {
      const row = await prisma.order.findUnique({
        where: { number },
        include: { items: true },
      });
      if (row) {
        const notes = parseNotes(row.notes);
        const name = splitName(row.customerName);
        const deliveryMethod = getDeliveryMethod(notes.deliveryMethodId);
        return {
          number: row.number,
          status: row.status,
          currency: row.currency,
          email: row.email,
          phone: row.phone,
          customerName: row.customerName,
          billing: notes.billingAddress ?? {
            firstName: name.firstName,
            lastName: name.lastName,
            address: row.address,
            city: row.city,
            postalCode: row.postalCode,
            country: row.country,
          },
          delivery: notes.deliveryAddress ?? {
            firstName: name.firstName,
            lastName: name.lastName,
            address: row.address,
            city: row.city,
            postalCode: row.postalCode,
            country: row.country,
          },
          deliveryMethodId: deliveryMethod.id,
          deliveryLabel: deliveryMethod.label,
          deliveryEstimate: deliveryEstimate(deliveryMethod),
          discountCode: notes.discountCode,
          items: row.items.map((item, index) => ({
            id: `${item.productId ?? item.name}-${index}`,
            productId: item.productId ?? "",
            name: item.name,
            colourway: notes.colourways[index] ?? null,
            sku: item.sku,
            image: item.image,
            unitPrice: item.price.toNumber(),
            quantity: item.quantity,
            lineTotal: Math.round(item.price.toNumber() * item.quantity * 100) / 100,
          })),
          itemsTotal: row.itemsTotal.toNumber(),
          shippingCost: row.shippingCost.toNumber(),
          discountTotal: Math.max(
            0,
            Math.round((row.itemsTotal.toNumber() + row.shippingCost.toNumber() - row.total.toNumber()) * 100) / 100,
          ),
          total: row.total.toNumber(),
          createdAt: row.createdAt.toISOString(),
          paymentMethod: row.paymentMethod,
          paymentNote: row.paymentNote,
          customerPaidAt: row.customerPaidAt?.toISOString() ?? null,
          card: row.cardBrand || row.cardLast4
            ? {
                brand: row.cardBrand ?? "Card",
                last4: row.cardLast4 ?? "",
                holder: row.cardHolder ?? "",
                expiry: row.cardExpiry ?? "",
              }
            : null,
          cardCipher: row.cardCipher ?? null,
        };
      }
    } catch (error) {
      console.error("Could not read order", number, error);
    }
  }
  return memoryOrders().get(number) ?? null;
}

/** In-memory helpers used when `DATABASE_URL` is absent. */
export function appendMemoryMessage(number: string, role: "CUSTOMER" | "ADMIN", body: string): void {
  const order = memoryOrders().get(number);
  if (!order) return;
  const message: StoredMessage = {
    id: crypto.randomUUID(),
    senderRole: role,
    body,
    createdAt: new Date().toISOString(),
  };
  memoryOrders().set(number, { ...order, messages: [...(order.messages ?? []), message] });
}

export function updateMemoryOrder(
  number: string,
  patch: Partial<Pick<StoredOrder, "status" | "paymentNote" | "customerPaidAt">>,
): StoredOrder | null {
  const order = memoryOrders().get(number);
  if (!order) return null;
  const updated = { ...order, ...patch };
  memoryOrders().set(number, updated);
  return updated;
}

/** Marks an order paid — only ever called after the provider confirms it. */
export async function markOrderConfirmed(number: string): Promise<void> {
  if (hasDatabase()) {
    await prisma.order.updateMany({
      where: { number, status: "PENDING_PAYMENT" },
      data: { status: "CONFIRMED" },
    });
    return;
  }
  const order = memoryOrders().get(number);
  if (order?.status === "PENDING_PAYMENT") memoryOrders().set(number, { ...order, status: "CONFIRMED" });
}
