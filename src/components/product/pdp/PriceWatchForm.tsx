"use client";

import React, { useState } from "react";
import { Bell } from "lucide-react";

/**
 * "Tell me if it drops below X."
 *
 * The PDP already says "add it to your watchlist"; until this existed nothing
 * wrote a `PriceWatch` row, so the Closer bot's price-drop loop had an empty
 * table and could never send anything.
 */
export default function PriceWatchForm({
  productId,
  price,
  currency,
}: {
  productId: string;
  price: number;
  currency: string;
}) {
  const [email, setEmail] = useState("");
  const [threshold, setThreshold] = useState(String(Math.floor(price * 0.9)));
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState("sending");
    setMessage("");

    try {
      const response = await fetch("/api/price-watch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, email, threshold }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        watchers?: number;
        threshold?: number;
      };

      if (!response.ok) {
        setState("error");
        setMessage(data.error ?? "Could not save your watch just now.");
        return;
      }

      setState("done");
      setMessage(
        `We'll email you the moment it drops to ${Number(data.threshold ?? threshold).toFixed(2)} ${currency}.`,
      );
    } catch {
      setState("error");
      setMessage("Network error — try again in a moment.");
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 border border-hairline p-4 sm:p-5">
      <p className="flex items-center gap-2 text-label text-ink">
        <Bell className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        Price watch
      </p>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
        Not ready today? Set a target and we&apos;ll email you if it drops.
      </p>

      {state === "done" ? (
        <p className="mt-3 text-[12.5px] leading-relaxed text-ink" role="status" aria-live="polite">
          {message}
        </p>
      ) : (
        <>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="watch-email" className="sr-only">
              Email address
            </label>
            <input
              id="watch-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="h-10 flex-1 border border-hairline bg-white px-3 text-[13px] text-ink outline-none focus:border-ink"
            />
            <label htmlFor="watch-price" className="sr-only">
              Target price in {currency}
            </label>
            <input
              id="watch-price"
              type="number"
              min="1"
              step="1"
              required
              value={threshold}
              onChange={(event) => setThreshold(event.target.value)}
              className="h-10 w-full border border-hairline bg-white px-3 text-[13px] tabular-nums text-ink outline-none focus:border-ink sm:w-28"
            />
            <button
              type="submit"
              disabled={state === "sending"}
              className="btn-primary h-10 shrink-0 px-5 disabled:opacity-60"
            >
              {state === "sending" ? "Saving…" : "Watch"}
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
