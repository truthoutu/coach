import { PrismaClient } from "@prisma/client";
import { OrderContext, ExtractedEntities } from "./types";

/**
 * Order lookup for the support bot.
 *
 * The storefront schema has no separate `User` table and `Order` carries no
 * tracking columns, so the customer block is derived from the order itself and
 * the shipping address is rebuilt from the address fields that do exist.
 * Anything the schema cannot answer (tracking, carrier, ETA) stays `undefined`
 * rather than being invented, so the bot says "unknown" instead of a wrong
 * answer.
 */
export async function resolveOrderContext(
  prisma: PrismaClient,
  email: string,
  orderNumbers: string[]
): Promise<OrderContext> {
  const order = await prisma.order.findFirst({
    where:
      orderNumbers.length > 0
        ? { number: { in: orderNumbers }, email }
        : { email },
    orderBy: { createdAt: "desc" },
    include: {
      items: {
        include: { product: true },
      },
    },
  });

  if (!order) {
    return {
      order: null,
      items: [],
      customer: {
        id: "",
        email,
        name: "",
        orderCount: 0,
        totalSpent: 0,
      },
    };
  }

  const allOrders = await prisma.order.findMany({
    where: { email: order.email },
    select: { total: true },
  });
  const totalSpent = allOrders.reduce((sum, o) => sum + o.total.toNumber(), 0);

  return {
    order: {
      id: order.id,
      number: order.number,
      status: order.status,
      total: order.total.toNumber(),
      currency: order.currency,
      paymentMethod: order.paymentMethod,
      createdAt: order.createdAt,
      shippingAddress: [
        order.address,
        order.city,
        order.postalCode,
        order.country,
      ]
        .filter(Boolean)
        .join(", "),
    },
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId ?? "",
      productName: item.name,
      sku: item.sku ?? item.product?.sku ?? "N/A",
      quantity: item.quantity,
      price: item.price.toNumber(),
    })),
    customer: {
      id: "",
      email: order.email,
      name: order.customerName,
      orderCount: allOrders.length,
      totalSpent,
    },
  };
}

/**
 * Order number the customer is asking about. The support inbox only carries
 * order numbers as extracted entities, so there is nothing to look up from the
 * sender address alone — the caller falls back to the latest order in that case.
 */
export function findOrderByEmail(entities: ExtractedEntities): string | null {
  if (entities.orderNumbers.length > 0) {
    return entities.orderNumbers[0];
  }
  return null;
}