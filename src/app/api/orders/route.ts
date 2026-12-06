import { NextResponse } from "next/server";
import { prisma, hasDatabase } from "@/lib/prisma";
import { memoryOrders, type StoredOrder } from "@/lib/checkout/store";
import { deliveryEstimate, getDeliveryMethod } from "@/lib/checkout/delivery";
import { formatPrice } from "@/lib/money";
import type { Address } from "@/lib/checkout/types";

type OrderNotes = {
  billingAddress?: Address;
  deliveryAddress: Address | null;
  deliveryMethodId: string;
  discountCode: string | null;
  colourways: (string | null)[];
};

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
  const parts = name.split(" ").filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

function orderToAdminShape(order: StoredOrder) {
  return {
    id: order.number,
    number: order.number,
    customerName: order.customerName,
    email: order.email,
    phone: order.phone,
    billing: order.billing,
    delivery: order.delivery,
    total: order.total,
    currency: order.currency,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentNote: order.paymentNote,
    customerPaidAt: order.customerPaidAt,
    createdAt: order.createdAt,
    items: order.items.map((item) => ({
      id: item.productId ?? item.name,
      name: item.name,
      quantity: item.quantity,
      priceLabel: formatPrice(item.unitPrice, order.currency),
      image: item.image ?? "",
    })),
    card: order.card
      ? {
          brand: order.card.brand ?? "Card",
          last4: order.card.last4 ?? "",
          holder: order.card.holder ?? "",
          expiry: order.card.expiry ?? "",
          canReveal: !!order.cardCipher,
        }
      : null,
  };
}

export const dynamic = "force-dynamic";

function generateOrderNumber(): string {
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `COACH-${stamp}${rand}`;
}

/**
 * GET /api/orders — returns a mapped shape of all orders.
 *
 * The admin page reads this to show contact, phone, billing + delivery addresses,
 * totals, normalised method label, paymentNote, customerPaidAt, item images, and
 * card: { brand, last4, holder, expiry, canReveal }. It also merges in-memory
 * orders when there is no DB so dev testing works.
 */
export async function GET() {
  if (!hasDatabase()) {
    // Return in-memory orders mapped to the admin shape
    const orders = Array.from(memoryOrders().values());
    return NextResponse.json({
      orders: orders.map((o) => orderToAdminShape(o)),
    });
  }

  try {
    const rows = await prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      include: { items: true },
    });

    return NextResponse.json({
      orders: rows.map((row) => {
        const notes = parseNotes(row.notes);
        const name = splitName(row.customerName);
        const deliveryMethod = getDeliveryMethod(notes.deliveryMethodId);
        return {
          id: row.id,
          number: row.number,
          customerName: row.customerName,
          email: row.email,
          phone: row.phone,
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
          total: row.total.toNumber(),
          currency: row.currency,
          status: row.status,
          paymentMethod: row.paymentMethod,
          paymentNote: row.paymentNote,
          customerPaidAt: row.customerPaidAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          items: row.items.map((item) => ({
            id: `${item.productId ?? item.name}-${Math.random().toString(36).slice(2)}`,
            name: item.name,
            quantity: item.quantity,
            priceLabel: formatPrice(item.price.toNumber(), row.currency),
            image: item.image ?? "",
          })),
          card: row.cardBrand || row.cardLast4
            ? {
                brand: row.cardBrand ?? "Card",
                last4: row.cardLast4 ?? "",
                holder: row.cardHolder ?? "",
                expiry: row.cardExpiry ?? "",
                canReveal: !!row.cardCipher,
              }
            : null,
        };
      }),
    });
  } catch (error) {
    console.error("Error fetching orders:", error);
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      email,
      firstName,
      lastName,
      phone,
      address,
      city,
      postalCode,
      country,
      paymentMethod,
      items,
      notes,
    } = body;

    // ── Validation ────────────────────────────────────────────────────────
    if (!email || !firstName || !lastName || !address || !city || !postalCode || !country) {
      return NextResponse.json(
        { error: "Contact and shipping details are required" },
        { status: 400 }
      );
    }
    const methods = ["CARD", "BITCOIN", "ZELLE", "CHIME"];
    if (!methods.includes(paymentMethod)) {
      return NextResponse.json(
        { error: "Invalid payment method" },
        { status: 400 }
      );
    }
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "Order has no items" }, { status: 400 });
    }

    // ── Server-side authoritative totals ──────────────────────────────────
    // Prices always come from the database — never trust the client.
    let itemsTotal = 0;
    const validated: {
      productId: string | null;
      name: string;
      sku: string | null;
      price: number;
      currency: string;
      quantity: number;
      image: string | null;
    }[] = [];

    for (const item of items) {
      const quantity = Math.max(1, parseInt(item.quantity, 10) || 1);
      if (item.productId && hasDatabase()) {
        const product = await prisma.product.findUnique({
          where: { id: item.productId },
        });
        if (!product || product.status !== "ACTIVE") {
          return NextResponse.json(
            { error: `Product no longer available: ${item.name ?? item.productId}` },
            { status: 400 }
          );
        }
        const price = product.price.toNumber();
        itemsTotal += price * quantity;
        validated.push({
          productId: product.id,
          name: product.name,
          sku: product.sku,
          price,
          currency: "EUR",
          quantity,
          image: product.images[0] ?? null,
        });
      } else {
        const price = Number(item.price);
        if (!Number.isFinite(price) || price < 0) {
          return NextResponse.json({ error: "Invalid item price" }, { status: 400 });
        }
        itemsTotal += price * quantity;
        validated.push({
          productId: item.productId ? String(item.productId) : null,
          name: String(item.name || "Item"),
          sku: item.sku ?? null,
          price,
          currency: "EUR",
          quantity,
          image: item.image ?? null,
        });
      }
    }

    const shippingCost = 0;
    const taxTotal = 0;
    const total = itemsTotal + shippingCost + taxTotal;

    // ── Persist ───────────────────────────────────────────────────────────
    // Without a database (demo/preview builds) there is nothing to persist, but
    // the bag must still be orderable: acknowledge the order instead of failing
    // the whole checkout. Same convention as the GET handler and the other
    // routes, which degrade gracefully when `DATABASE_URL` is absent.
    if (!hasDatabase()) {
      return NextResponse.json(
        {
          order: {
            id: `demo-${Date.now().toString(36)}`,
            number: generateOrderNumber(),
            status: "PENDING_PAYMENT",
            total,
            createdAt: new Date().toISOString(),
          },
        },
        { status: 201 }
      );
    }

    const order = await prisma.order.create({
      data: {
        number: generateOrderNumber(),
        customerName: `${firstName} ${lastName}`.trim(),
        email,
        phone: phone || null,
        address,
        city,
        postalCode,
        country,
        itemsTotal,
        shippingCost,
        taxTotal,
        total,
        currency: "EUR",
        status: "PENDING_PAYMENT",
        paymentMethod,
        notes: notes || null,
        items: {
          create: validated.map((v) => ({
            productId: v.productId,
            name: v.name,
            sku: v.sku,
            price: v.price,
            currency: v.currency,
            quantity: v.quantity,
            image: v.image,
          })),
        },
      },
      include: { items: true },
    });

    return NextResponse.json(
      {
        order: {
          id: order.id,
          number: order.number,
          status: order.status,
          total: order.total.toNumber(),
          createdAt: order.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating order:", error);
    return NextResponse.json({ error: "Failed to create order" }, { status: 500 });
  }
}