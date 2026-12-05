"use client";

import React, { useState } from "react";
import { useCart } from "@/context/CartContext";

/**
 * Cart capture — the input side of the Closer bot's recovery ladder.
 *
 * The cart lives in localStorage, so the server has never seen an abandoned
 * bag. The moment a shopper leaves an email here, a `CartLead` exists and the
 * worker can run its 1h / 24h / 72h sequence against something real.
 */
export default function CartCapture() {
  const { cart, subtotal } = useCart();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (cart.length === 0) return;
    setState("sending");
    setMessage("");

    try {
      const response = await fetch("/api/cart/lead", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          items: cart.map((item) => ({
            name: item.name,
            price: item.price,
            quantity: item.quantity,
            url: `/bag/${item.productId}`,
          })),
          subtotal,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (!response.ok) {
        setState("error");
        setMessage(data.error ?? "Could not save your bag just now.");
        return;
      }

      setState("done");
      setMessage("Saved. We'll email this bag to you, and warn you if stock gets tight.");
    } catch {
      setState("error");
      setMessage("Network error — try again in a moment.");
    }
  }

  return (
    <form onSubmit={submit} className="mt-7 border-t border-hairline pt-5">
      <p className="text-label text-ink">Keep this bag</p>
      <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
        Send it to your inbox and we&apos;ll hold the stock notes with it.
      </p>

      {state === "done" ? (
        <p className="mt-3 text-[12px] text-ink" role="status" aria-live="polite">
          {message}
        </p>
      ) : (
        <>
          <div className="mt-3 flex gap-2">
            <label htmlFor="cart-capture-email" className="sr-only">
              Email address
            </label>
            <input
              id="cart-capture-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="h-10 flex-1 border border-hairline bg-white px-3 text-[13px] text-ink outline-none focus:border-ink"
            />
            <button
              type="submit"
              disabled={state === "sending"}
              className="btn-outline h-10 shrink-0 px-4 disabled:opacity-60"
            >
              {state === "sending" ? "Saving…" : "Send"}
            </button>
          </div>
          {state === "error" ? (
            <p className="mt-2 text-[11.5px] text-sale" role="alert">
              {message}
            </p>
          ) : null}
        </>
      )}
    </form>
  );
}
