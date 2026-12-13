"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { imageDeliveryUrl } from "@/lib/image-delivery";
import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus, X } from "lucide-react";
import { useCart, type CartItem } from "@/context/CartContext";
import { formatPrice } from "@/lib/money";

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

const EASE = [0.32, 0.72, 0, 1] as const;

/**
 * Slide-in bag panel, opened from the header bag icon. It reads and writes the
 * same `CartContext` as the cart page, so quantity edits here are reflected
 * everywhere immediately. Escape, the backdrop and the close button all dismiss
 * it; `/cart` and `/checkout` remain the full-page destinations.
 */
export default function CartDrawer({ isOpen, onClose }: CartDrawerProps) {
  const { cart, totalItems, subtotal, updateQuantity, removeFromCart } = useCart();

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Shopping bag">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="absolute inset-0 bg-black/40"
            onClick={onClose}
          />

          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.38, ease: EASE }}
            className="absolute right-0 top-0 bottom-0 flex w-[92%] max-w-md flex-col bg-white text-ink shadow-[-10px_0_34px_rgba(0,0,0,0.14)]"
          >
            {/* Drawer header */}
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-hairline px-5">
              <p className="text-label">
                Shopping Bag
                <span className="ml-2 text-muted tabular-nums">({totalItems})</span>
              </p>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close bag"
                className="p-1 transition-opacity hover:opacity-60"
              >
                <X className="h-5 w-5" strokeWidth={1.5} />
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
                <p className="headline-serif mb-3 text-2xl">Your bag is empty.</p>
                <p className="mb-8 text-[13px] leading-relaxed text-muted">
                  Pieces you add will be saved here for later.
                </p>
                <Link
                  href="/category/new"
                  onClick={onClose}
                  className="border border-ink px-8 py-3 text-label transition-colors hover:bg-ink hover:text-white"
                >
                  Continue Shopping
                </Link>
              </div>
            ) : (
              <>
                <ul className="flex-1 divide-y divide-hairline overflow-y-auto px-5">
                  {cart.map((item) => (
                    <CartLine
                      key={item.id}
                      item={item}
                      onClose={onClose}
                      onQuantity={updateQuantity}
                      onRemove={removeFromCart}
                    />
                  ))}
                </ul>

                <div className="shrink-0 border-t border-hairline px-5 py-5">
                  <div className="mb-1 flex items-baseline justify-between">
                    <span className="text-label">Subtotal</span>
                    <span className="text-[15px] tabular-nums">{formatPrice(subtotal)}</span>
                  </div>
                  <p className="mb-4 text-[11px] text-muted">
                    Complimentary shipping &amp; returns on all orders.
                  </p>
                  <div className="flex flex-col gap-2">
                    <Link
                      href="/checkout"
                      onClick={onClose}
                      className="bg-onyx py-3.5 text-center text-label text-white transition-opacity hover:opacity-85"
                    >
                      Checkout
                    </Link>
                    <Link
                      href="/cart"
                      onClick={onClose}
                      className="border border-ink py-3.5 text-center text-label transition-colors hover:bg-ink hover:text-white"
                    >
                      View Bag
                    </Link>
                  </div>
                </div>
              </>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ── One bag line ─────────────────────────────────────────────────────────── */

function CartLine({
  item,
  onClose,
  onQuantity,
  onRemove,
}: {
  item: CartItem;
  onClose: () => void;
  onQuantity: (id: string, quantity: number) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <li className="flex gap-4 py-5">
      <Link
        href={`/product/${item.productId}`}
        onClick={onClose}
        className="relative h-[96px] w-[72px] shrink-0 overflow-hidden bg-canvas"
      >
        {item.image && (
          <Image src={imageDeliveryUrl(item.image, { width: 144 })} alt={item.name} fill sizes="72px" className="object-cover" />
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <Link
            href={`/product/${item.productId}`}
            onClick={onClose}
            className="line-clamp-2 text-[13px] leading-snug underline-offset-4 hover:underline"
          >
            {item.name}
          </Link>
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            aria-label={`Remove ${item.name}`}
            className="shrink-0 text-muted transition-colors hover:text-ink"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>

        <p className="mt-1 text-[13px] text-ink-soft">{formatPrice(item.price * item.quantity)}</p>

        <div className="mt-auto flex items-center gap-3 pt-3">
          <div className="flex items-center border border-hairline">
            <button
              type="button"
              onClick={() => onQuantity(item.id, item.quantity - 1)}
              aria-label={`Decrease quantity of ${item.name}`}
              className="p-1.5 transition-colors hover:bg-canvas"
            >
              <Minus className="h-3 w-3" strokeWidth={1.5} />
            </button>
            <span className="w-7 text-center text-[12px] tabular-nums">{item.quantity}</span>
            <button
              type="button"
              onClick={() => onQuantity(item.id, item.quantity + 1)}
              aria-label={`Increase quantity of ${item.name}`}
              className="p-1.5 transition-colors hover:bg-canvas"
            >
              <Plus className="h-3 w-3" strokeWidth={1.5} />
            </button>
          </div>
          <span className="text-[11px] text-muted tabular-nums">
            {formatPrice(item.price)} each
          </span>
        </div>
      </div>
    </li>
  );
}

