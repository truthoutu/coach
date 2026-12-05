/**
 * Client-side plumbing for the bag write.
 *
 * `PurchaseControls` shows a real loading state, so something has to actually
 * wait for something. Two async steps live here: the POST that validates the
 * style/colour/stock, and a short check that the line the server confirmed has
 * really been persisted by `CartContext` before the button claims success.
 */

export interface BagLine {
  id: string;
  productId: string;
  name: string;
  variantName: string;
  sku: string | null;
  price: number;
  priceLabel: string;
  image: string;
  category: string;
  inventory: number;
  quantity: number;
}

export type CartRequestCode = "network" | "product" | "variant" | "stock" | "rejected";

export class CartRequestError extends Error {
  readonly code: CartRequestCode;
  readonly available?: number;

  constructor(message: string, code: CartRequestCode, available?: number) {
    super(message);
    this.name = "CartRequestError";
    this.code = code;
    this.available = available;
  }
}

/** Adds one line via the validated bag endpoint. Throws `CartRequestError`. */
export async function requestAddToBag(input: {
  productId: string;
  colourway: string;
  quantity: number;
}): Promise<BagLine> {
  let response: Response;
  try {
    response = await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      cache: "no-store",
    });
  } catch {
    throw new CartRequestError(
      "We couldn't reach the bag. Check your connection and try again.",
      "network",
    );
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  const payload = (data ?? {}) as {
    line?: BagLine;
    error?: string;
    code?: string;
    available?: number;
  };

  if (!response.ok || !payload.line) {
    const code: CartRequestCode =
      payload.code === "variant" || payload.code === "stock"
        ? payload.code
        : response.status === 404
          ? "product"
          : response.status === 503
            ? "network"
            : response.status === 409
              ? "stock"
              : "network";

    const fallback =
      code === "product"
        ? "This product is no longer available."
        : code === "network"
          ? "The bag is temporarily unavailable. Please try again."
          : "We couldn't add this item to your bag. Please try again.";

    throw new CartRequestError(
      typeof payload.error === "string" && payload.error.trim().length > 0
        ? payload.error.trim()
        : fallback,
      code,
      typeof payload.available === "number" ? payload.available : undefined,
    );
  }

  return payload.line;
}

function storageIsWritable(): boolean {
  try {
    const probe = "__coach_bag_probe__";
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

function readPersistedQuantity(storageKey: string, lineId: string): number {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { id?: string; quantity?: number }[];
    if (!Array.isArray(parsed)) return 0;
    const line = parsed.find((item) => item && item.id === lineId);
    return typeof line?.quantity === "number" ? line.quantity : 0;
  } catch {
    return 0;
  }
}

/**
 * Waits for `CartContext` to flush the line to storage.
 *
 * The context persists in an effect, so the write lands a frame or two after
 * the state update. Resolves `true` as soon as the line reaches `minimum`
 * (or when storage is unavailable and therefore unverifiable), `false` if the
 * write never lands — which is what lets the button report a failure instead
 * of a success the device would forget on reload.
 */
export async function waitForPersistedQuantity(
  storageKey: string,
  lineId: string,
  minimum: number,
  timeoutMs = 1500,
): Promise<boolean> {
  if (readPersistedQuantity(storageKey, lineId) >= minimum) return true;
  if (!storageIsWritable()) return true;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => window.setTimeout(resolve, 40));
    if (readPersistedQuantity(storageKey, lineId) >= minimum) return true;
  }
  return false;
}
