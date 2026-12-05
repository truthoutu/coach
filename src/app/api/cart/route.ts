import { NextResponse } from "next/server";
import { getCatalogueProduct } from "@/lib/catalog";
import { cartLineIdFor } from "@/lib/product-variants";
import { formatPrice } from "@/lib/money";

/**
 * Bag writes go through the server so the Add to Bag button can tell the truth.
 *
 * The product page used to add straight into `CartContext` and show "Added"
 * immediately — a success message that no code could contradict, even when the
 * colour was sold out or the style had been retired. This handler resolves the
 * product and the exact colourway, re-checks stock, and returns the canonical
 * line (id, price label, image, SKU) the client should store.
 *
 * It is deliberately stateless: the bag still lives in the browser
 * (`CartContext` + `/cart` + `/checkout` + `/api/orders`), so no new cart
 * table, session or cookie is introduced.
 */
export const dynamic = "force-dynamic";

const MAX_QUANTITY = 99;

function fail(error: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json(
    { error, ...extra },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid request body.", 400);
  }

  const payload = (body ?? {}) as {
    productId?: unknown;
    colourway?: unknown;
    quantity?: unknown;
  };

  const productKey = typeof payload.productId === "string" ? payload.productId.trim() : "";
  if (!productKey) return fail("A product is required.", 400);

  const requested = Number(payload.quantity ?? 1);
  if (!Number.isFinite(requested) || requested < 1) {
    return fail("Quantity must be at least 1.", 400);
  }
  const quantity = Math.min(MAX_QUANTITY, Math.floor(requested));

  let entry: Awaited<ReturnType<typeof getCatalogueProduct>> = null;
  try {
    entry = await getCatalogueProduct(productKey);
  } catch {
    return fail("We couldn't reach the bag service. Please try again.", 503);
  }
  if (!entry) return fail("This product is no longer available.", 404);

  const { row, colourways } = entry;
  const colourwayKey = typeof payload.colourway === "string" ? payload.colourway : null;
  const colourway = colourwayKey
    ? colourways.find((item) => item.key === colourwayKey)
    : colourways[0];

  if (!colourway) {
    return fail("That colour is no longer available. Please choose another.", 409, {
      code: "variant",
    });
  }
  if (colourway.inventory <= 0) {
    return fail(`${colourway.name} is sold out.`, 409, {
      code: "stock",
      available: 0,
    });
  }
  if (quantity > colourway.inventory) {
    return fail(
      `Only ${colourway.inventory} left in ${colourway.name}. Please reduce the quantity.`,
      409,
      { code: "stock", available: colourway.inventory },
    );
  }

  const isFirstColourway = colourways[0].key === colourway.key;

  return NextResponse.json(
    {
      line: {
        id: cartLineIdFor(row.id, colourway, isFirstColourway),
        productId: row.id,
        name: row.name,
        variantName: colourway.name,
        sku: colourway.sku,
        price: colourway.price,
        priceLabel: formatPrice(colourway.price, row.currency),
        image: colourway.images[0] ?? "",
        category: row.category,
        inventory: colourway.inventory,
        quantity,
      },
      available: colourway.inventory,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
