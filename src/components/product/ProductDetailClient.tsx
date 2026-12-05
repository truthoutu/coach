"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CART_STORAGE_KEY, useCart } from "@/context/CartContext";
import { formatPrice } from "@/lib/money";
import type { ReviewSummary } from "@/lib/reviews";
import {
  CartRequestError,
  requestAddToBag,
  waitForPersistedQuantity,
} from "@/lib/cart-request";
import { cartLineIdFor, stockLabel, type Colourway } from "@/lib/product-variants";
import { MessageCircle, RotateCcw, Truck } from "lucide-react";
import { WishlistToggle } from "@/components/layout/WishlistButton";
import { catalogMaterials } from "@/lib/product-materials";
import ProductGallery from "./pdp/ProductGallery";
import ProductVariants from "./pdp/ProductVariants";
import PurchaseControls, { type AddPhase } from "./pdp/PurchaseControls";
import PdpAccordion from "./pdp/PdpAccordion";
import StickyProductHeader from "./pdp/StickyProductHeader";
import FixedPurchaseBar from "./pdp/FixedPurchaseBar";

export interface ProductDetailProps {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  price: number;
  compareAtPrice: number | null;
  currency: string;
  category: string;
  subcategory: string | null;
  gender: string;
  collection: string | null;
  image: string;
  images: string[];
  sku: string | null;
  inventory: number;
  isNew: boolean;
  /** Resolved server-side; always at least one entry. */
  colourways: Colourway[];
  hasRecordedColors: boolean;
}

/** How long the green "adding" state is held before it can flip to a result. */
const MIN_BUSY_MS = 240;
/** How long "Added" stays before the button returns to black. */
const SUCCESS_MS = 2200;

/**
 * Product detail experience.
 *
 * Owns the whole client-side interaction for the page: gallery index, selected
 * colourway, quantity, the bag-write state machine and the scroll choreography
 * (compact product header + fixed purchase bar). Data still arrives from the
 * server component — this file never fetches product data, and the bag write
 * goes through `/api/cart` → `CartContext` so the header count, the drawer, the
 * cart page and checkout all stay on the same lines.
 */
export default function ProductDetailClient({
  product,
  reviewSummary,
}: {
  product: ProductDetailProps;
  reviewSummary: ReviewSummary;
}) {
  const { addToCart, cart } = useCart();
  const router = useRouter();

  // Defensive: the page resolves colourways, but a single-colour fallback keeps
  // `colourway` total even if a caller forgets to pass them.
  const colourways = useMemo<Colourway[]>(
    () =>
      product.colourways && product.colourways.length > 0
        ? product.colourways
        : [
            {
              key: "signature",
              name: "As shown",
              images:
                product.images.length > 0
                  ? product.images
                  : [product.image].filter(Boolean),
              sku: product.sku,
              price: product.price,
              compareAtPrice: product.compareAtPrice,
              inventory: product.inventory,
            },
          ],
    [product],
  );

  const [colourIndex, setColourIndex] = useState(0);
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [phase, setPhase] = useState<AddPhase>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showHeader, setShowHeader] = useState(false);
  const [showBar, setShowBar] = useState(false);
  const [footerInView, setFooterInView] = useState(false);

  const titleRef = useRef<HTMLDivElement>(null);
  const buyRef = useRef<HTMLDivElement>(null);
  const successTimer = useRef<number | null>(null);
  const adding = useRef(false);

  const colourway = colourways[Math.min(Math.max(colourIndex, 0), colourways.length - 1)];
  const isFirstColourway = colourways[0].key === colourway.key;
  const gallery =
    colourway.images.length > 0 ? colourway.images : [product.image].filter(Boolean);

  const soldOut = colourway.inventory <= 0;
  const maxQuantity = Math.min(99, Math.max(1, colourway.inventory || 99));
  const priceLabel = formatPrice(colourway.price, product.currency);
  const compareAtPriceLabel =
    colourway.compareAtPrice !== null && colourway.compareAtPrice > colourway.price
      ? formatPrice(colourway.compareAtPrice, product.currency)
      : null;
  const materials = catalogMaterials(product.name, product.description);
  const stock = stockLabel(colourway.inventory);
  const stockTone =
    colourway.inventory <= 0
      ? "text-sale"
      : colourway.inventory <= 4
        ? "text-promo"
        : "text-muted";

  /** Colourway switch: gallery, quantity ceiling and any stale error reset. */
  const selectColourway = useCallback(
    (index: number) => {
      const next = colourways[index];
      if (!next) return;
      setColourIndex(index);
      setActiveImage(0);
      setQuantity((current) => Math.min(current, Math.max(1, next.inventory || 1)));
      setPhase("idle");
      setErrorMessage(null);
    },
    [colourways],
  );

  const changeQuantity = useCallback((next: number) => {
    setQuantity(next);
    setPhase((current) => (current === "error" ? "idle" : current));
    setErrorMessage(null);
  }, []);

  useEffect(() => {
    return () => {
      if (successTimer.current) window.clearTimeout(successTimer.current);
    };
  }, []);

  /**
   * The bag write, with visible consequences.
   *
   * 1. POST the style + colourway + quantity to `/api/cart` (stock is checked
   *    server-side, so a sold-out colour can no longer "succeed").
   * 2. Store the canonical line returned by the server.
   * 3. Wait until `CartContext` has actually flushed that line to storage.
   * 4. Only then show "Added" (and, for Buy Now, navigate).
   *
   * Any failure lands in the error state with a message the shopper can act on,
   * and the line is never written — so the badge can never count an item the
   * cart page would not show.
   */
  const addToBag = useCallback(async (): Promise<boolean> => {
    if (soldOut) {
      setPhase("error");
      setErrorMessage(
        `${colourway.name} is sold out. Please choose another colour.`,
      );
      return false;
    }
    if (adding.current) return false;
    adding.current = true;

    if (successTimer.current) window.clearTimeout(successTimer.current);
    setPhase("loading");
    setErrorMessage(null);

    const startedAt = Date.now();
    const lineId = cartLineIdFor(product.id, colourway, isFirstColourway);
    const alreadyInBag = cart.find((item) => item.id === lineId)?.quantity ?? 0;

    try {
      const line = await requestAddToBag({
        productId: product.id,
        colourway: colourway.key,
        quantity,
      });

      addToCart(
        {
          id: line.id,
          productId: line.productId,
          name: line.name,
          variantName: line.variantName,
          price: line.price,
          priceLabel: line.priceLabel,
          image: line.image,
          category: line.category,
        },
        line.quantity,
      );

      const persisted = await waitForPersistedQuantity(
        CART_STORAGE_KEY,
        line.id,
        alreadyInBag + line.quantity,
      );

      const holdFor = MIN_BUSY_MS - (Date.now() - startedAt);
      if (holdFor > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, holdFor));
      }

      if (!persisted) {
        throw new CartRequestError(
          "Your bag couldn't be saved on this device. Please check your storage settings and try again.",
          "rejected",
        );
      }

      setPhase("success");
      successTimer.current = window.setTimeout(() => setPhase("idle"), SUCCESS_MS);
      return true;
    } catch (error) {
      setPhase("error");
      setErrorMessage(
        error instanceof CartRequestError
          ? error.message
          : "We couldn't add this item to your bag. Please try again.",
      );
      return false;
    } finally {
      adding.current = false;
    }
  }, [
    addToCart,
    cart,
    colourway,
    isFirstColourway,
    product.id,
    quantity,
    soldOut,
  ]);

  /** Buy Now is Add to Bag plus a route change — but only if the line stuck. */
  const buyNow = useCallback(async () => {
    const added = await addToBag();
    if (added) {
      try {
        sessionStorage.setItem(
          "coach1:checkout:buy-now",
          JSON.stringify({
            id: product.id,
            productId: product.id,
            name: product.name,
            variantName: colourway?.name,
            quantity,
            image: product.images?.[0] ?? "",
          }),
        );
      } catch {
        /* Checkout falls back to the bag if session storage is unavailable. */
      }
      router.push("/checkout");
    }
  }, [addToBag, colourway?.name, product.id, product.images, product.name, quantity, router]);

  const barVisible = showBar && !footerInView;

  /**
   * Scroll choreography.
   * The compact header appears once the product name has scrolled away above
   * the fold; the fixed bar appears once the purchasing controls have, and
   * steps aside when the footer arrives so it never covers it. Both only react
   * to elements that have genuinely left through the top of the viewport — an
   * element simply sitting below the fold on first paint must not trigger
   * anything.
   *
   * Rectangles are measured on scroll rather than observed with an
   * IntersectionObserver: a single large scroll (a jump to an anchor, a restored
   * scroll position, a browser "back" restore) can move an element from below
   * the fold to above it between two frames, and an observer never sees an
   * intersection that was crossed inside one frame. Measuring always describes
   * where the element is now.
   */
  useEffect(() => {
    let frame = 0;

    const measure = () => {
      frame = 0;
      const buy = buyRef.current;
      const title = titleRef.current;
      const footer = document.querySelector("footer");

      setShowHeader(!!title && title.getBoundingClientRect().bottom <= 0);
      setShowBar(!!buy && buy.getBoundingClientRect().bottom <= 0);
      setFooterInView(
        !!footer && footer.getBoundingClientRect().top < window.innerHeight,
      );
    };

    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    return () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  const saving =
    colourway.compareAtPrice !== null && colourway.compareAtPrice > colourway.price
      ? colourway.compareAtPrice - colourway.price
      : 0;
  const discount =
    saving > 0 && colourway.compareAtPrice
      ? Math.round((saving / colourway.compareAtPrice) * 100)
      : 0;

  return (
    <>
      <div className="mx-auto w-full max-w-[1440px] pb-10 lg:px-10 lg:pb-20 lg:pt-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 lg:gap-14">
          {/* ── Gallery ────────────────────────────────────────────────── */}
          <div className="min-w-0">
            <ProductGallery
              images={gallery}
              name={product.name}
              index={Math.min(activeImage, Math.max(0, gallery.length - 1))}
              onIndexChange={setActiveImage}
            />
          </div>

          {/* ── Details ────────────────────────────────────────────────── */}
          <div className="product-information min-w-0 px-4 py-5 lg:max-w-[560px]">
            <div ref={titleRef} className="flex items-start justify-between gap-3">
              <h1 className="text-xl font-bold leading-tight lg:text-3xl">{product.name}</h1>
              {reviewSummary.count > 0 && (
                <a href="#reviews" className="shrink-0 bg-white px-2 py-1 text-sm" aria-label={`${reviewSummary.average} out of five, ${reviewSummary.count} reviews`}>
                  ★ {reviewSummary.average.toFixed(1)}
                </a>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-[19px] font-medium leading-none text-ink" data-pdp-price="">
                {priceLabel}
              </p>
              {compareAtPriceLabel && (
                <p className="text-[13px] leading-none text-muted line-through">
                  {compareAtPriceLabel}
                </p>
              )}
              <span className="ml-auto">
                <WishlistToggle productId={product.id} productName={product.name} />
              </span>
            </div>

            <p
              data-pdp-stock=""
              className={`mt-2 text-[10.5px] font-medium uppercase tracking-[0.12em] ${stockTone}`}
            >
              {stock}
            </p>

            {saving > 0 && (
              <p className="mt-2 text-[12.5px] font-medium text-promo">
                Save {formatPrice(saving, product.currency)} — {discount}% off
              </p>
            )}

            {product.hasRecordedColors && <ProductVariants
              colourways={colourways}
              selected={colourIndex}
              onSelect={selectColourway}
            />}

            <div ref={buyRef} className="mt-6">
              <PurchaseControls
                quantity={quantity}
                onQuantityChange={changeQuantity}
                onAddToBag={() => {
                  void addToBag();
                }}
                onBuyNow={() => {
                  void buyNow();
                }}
                phase={phase}
                errorMessage={errorMessage}
                soldOut={soldOut}
                max={maxQuantity}
              />

              {phase === "success" && (
                <div className="mt-2.5 flex justify-center">
                  <Link
                    href="/cart"
                    className="text-[11px] uppercase tracking-[0.12em] text-ink underline underline-offset-4 transition-opacity hover:opacity-60"
                  >
                    View Bag
                  </Link>
                </div>
              )}

              <p className="mt-2.5 text-[11px] leading-snug text-muted">
                Complimentary express shipping · 30-day returns
              </p>
            </div>
            <div className="mt-7 border-t border-hairline">
              <PdpAccordion title="Product Details">
                <dl className="product-specs">
                  {colourway.sku && <><dt>Style Number</dt><dd>{colourway.sku}</dd></>}
                  {product.subcategory && <><dt>Style</dt><dd>{product.subcategory}</dd></>}
                  {materials.length > 0 && <><dt>Materials</dt><dd>{materials.join(", ")}</dd></>}
                  {product.collection && <><dt>Collection</dt><dd>{product.collection}</dd></>}
                  {product.gender && <><dt>Designed for</dt><dd>{product.gender}</dd></>}
                  {product.description && <><dt>Editor’s Notes</dt><dd>{product.description}</dd></>}
                </dl>
              </PdpAccordion>

              <PdpAccordion title="Shipping &amp; Returns">
                <ul className="flex flex-col gap-1.5">
                  <li>Complimentary express shipping on every order.</li>
                  <li>
                    30-day returns on unused items in original condition —{" "}
                    <Link
                      href="/returns"
                      className="underline underline-offset-2 transition-colors hover:text-ink"
                    >
                      details
                    </Link>
                    .
                  </li>
                  <li>
                    Shipping windows and international delivery —{" "}
                    <Link
                      href="/shipping"
                      className="underline underline-offset-2 transition-colors hover:text-ink"
                    >
                      details
                    </Link>
                    .
                  </li>
                </ul>
              </PdpAccordion>

              <PdpAccordion title="Need Help?">
                <p>
                  Our team is available seven days a week via live chat —{" "}
                  <Link
                    href="/customer-care"
                    className="underline underline-offset-2 transition-colors hover:text-ink"
                  >
                    contact us
                  </Link>
                  .
                </p>
              </PdpAccordion>
            </div>

            <div className="mt-7 space-y-3 border-t border-hairline pt-6 text-[12px] text-ink-soft">
              <div className="flex items-center gap-3">
                <Truck
                  className="h-4 w-4 shrink-0 text-ink"
                  strokeWidth={1.25}
                  aria-hidden="true"
                />
                <span>Complimentary Express Shipping</span>
              </div>
              <div className="flex items-center gap-3">
                <RotateCcw
                  className="h-4 w-4 shrink-0 text-ink"
                  strokeWidth={1.25}
                  aria-hidden="true"
                />
                <span>30-Day Returns</span>
              </div>
              <div className="flex items-center gap-3">
                <MessageCircle
                  className="h-4 w-4 shrink-0 text-ink"
                  strokeWidth={1.25}
                  aria-hidden="true"
                />
                <span>Questions? Our team is here 7 days a week</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <StickyProductHeader
        visible={showHeader}
        name={product.name}
        variantName={product.hasRecordedColors ? colourway.name : null}
        priceLabel={priceLabel}
        image={gallery[0] ?? ""}
        rating={reviewSummary.average}
        reviewCount={reviewSummary.count}
        backHref={`/category/${product.category.toLowerCase()}`}
        onAddToBag={() => {
          void addToBag();
        }}
        phase={phase}
        soldOut={soldOut}
      />

      <FixedPurchaseBar
        visible={barVisible}
        quantity={quantity}
        onQuantityChange={changeQuantity}
        onAddToBag={() => {
          void addToBag();
        }}
        onBuyNow={() => {
          void buyNow();
        }}
        phase={phase}
        errorMessage={errorMessage}
        soldOut={soldOut}
        max={maxQuantity}
        colourName={product.hasRecordedColors ? colourway.name : "As shown"}
        inventory={colourway.inventory}
      />
    </>
  );
}


