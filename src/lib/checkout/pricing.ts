import "server-only";

import { getCatalogueProduct } from "@/lib/catalog";
import { cartLineIdFor } from "@/lib/product-variants";
import { DEFAULT_CURRENCY } from "@/lib/money";
import { DEFAULT_DELIVERY_METHOD } from "./delivery";
import { summarise } from "./estimate";
import type { PricedLine, QuantityAdjustment, QuoteResult } from "./types";

/**
 * Server-side pricing for the checkout.
 *
 * The browser's bag is a cache: it remembers what the shopper chose, not what it
 * costs. Every quote and every payment session is built here instead — the
 * product and colourway are looked up in the catalogue, the price comes from the
 * catalogue, stock is re-checked, and the totals are computed from those numbers.
 * A tampered `price` in localStorage therefore changes nothing.
 */

export const MAX_LINE_QUANTITY = 99;
export const MAX_LINES = 20;

export type CheckoutErrorCode = "empty" | "product" | "stock" | "unavailable";

export class CheckoutError extends Error {
  readonly status: number;
  readonly code: CheckoutErrorCode;

  constructor(message: string, status: number, code: CheckoutErrorCode) {
    super(message);
    this.name = "CheckoutError";
    this.status = status;
    this.code = code;
  }
}

export interface BagLineInput {
  productId: string;
  /** Colourway key (`chocolate`); preferred when present. */
  colourway: string | null;
  /** Human colour name carried by the bag line, used when no key is known. */
  variantName: string | null;
  quantity: number;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Accepts the client bag shape (`{ productId, variantName, quantity }`) and
 * returns a bounded, deduplicated request. Unknown fields are ignored.
 */
export function parseBagLines(input: unknown): BagLineInput[] {
  if (!Array.isArray(input)) {
    throw new CheckoutError("Your bag is empty.", 400, "empty");
  }

  const lines: BagLineInput[] = [];

  for (const raw of input.slice(0, MAX_LINES)) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Record<string, unknown>;
    const productId = readString(record.productId) ?? readString(record.id);
    if (!productId) continue;

    const quantity = Math.floor(Number(record.quantity ?? 1));
    if (!Number.isFinite(quantity) || quantity < 1) continue;

    lines.push({
      productId,
      colourway: readString(record.colourway),
      variantName: readString(record.variantName),
      quantity: Math.min(MAX_LINE_QUANTITY, quantity),
    });
  }

  if (lines.length === 0) {
    throw new CheckoutError("Your bag is empty.", 400, "empty");
  }
  return lines;
}

export function parseDeliveryMethodId(input: unknown): string {
  const value = readString(input);
  return value && value.length <= 24 ? value : DEFAULT_DELIVERY_METHOD;
}

/**
 * Resolves bag lines against the catalogue and prices them.
 *
 * Stock is clamped rather than thrown away: a colour that dropped to two units
 * sells two and records an adjustment the UI can explain, while a colour that
 * sold out entirely is dropped. Only an entirely unavailable bag is an error.
 */
export async function priceBag(
  input: BagLineInput[],
  options: { deliveryMethodId?: string | null; discountCode?: unknown } = {},
): Promise<QuoteResult> {
  const lines: PricedLine[] = [];
  const adjustments: QuantityAdjustment[] = [];

  for (const line of input) {
    let entry: Awaited<ReturnType<typeof getCatalogueProduct>>;
    try {
      entry = await getCatalogueProduct(line.productId);
    } catch {
      throw new CheckoutError(
        "We couldn’t price your bag just now. Please try again.",
        503,
        "unavailable",
      );
    }
    if (!entry) {
      throw new CheckoutError("A piece in your bag is no longer available.", 409, "product");
    }

    const { row, colourways } = entry;
    const byKey = line.colourway ? colourways.find((item) => item.key === line.colourway) : undefined;
    const byName = line.variantName
      ? colourways.find((item) => item.name.toLowerCase() === line.variantName!.toLowerCase())
      : undefined;
    const colourway = byKey ?? byName ?? colourways[0];

    const lineId = cartLineIdFor(row.id, colourway, colourways[0].key === colourway.key);

    if (colourway.inventory <= 0) {
      adjustments.push({
        lineId,
        name: row.name,
        requested: line.quantity,
        applied: 0,
        reason: "sold-out",
      });
      continue;
    }

    const applied = Math.min(line.quantity, colourway.inventory, MAX_LINE_QUANTITY);
    if (applied < line.quantity) {
      adjustments.push({
        lineId,
        name: `${row.name} — ${colourway.name}`,
        requested: line.quantity,
        applied,
        reason: "stock",
      });
    }

    lines.push({
      id: lineId,
      productId: row.id,
      name: row.name,
      colourway: colourway.name,
      sku: colourway.sku,
      image: colourway.images[0] ?? null,
      unitPrice: colourway.price,
      quantity: applied,
      lineTotal: Math.round(colourway.price * applied * 100) / 100,
    });
  }

  if (lines.length === 0) {
    throw new CheckoutError("These pieces are no longer available.", 409, "stock");
  }

  const summary = summarise(lines, options.deliveryMethodId, options.discountCode, {
    currency: DEFAULT_CURRENCY,
  });

  return { lines, ...summary, adjustments };
}
