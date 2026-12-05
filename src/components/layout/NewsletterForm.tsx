"use client";

import React, { useState } from "react";
import Link from "next/link";

type NewsletterState = "idle" | "loading" | "success" | "error";

interface NewsletterFormProps {
  /** Unique prefix so the form can be embedded on multiple pages without ID collisions. */
  idPrefix: string;
  /** Source tag recorded with the subscription (footer / homepage band / …). */
  source: string;
}

/**
 * Shared newsletter capture. Posts to the existing /api/newsletter route —
 * the payload contract (email, consent, source) is unchanged.
 */
export default function NewsletterForm({ idPrefix, source }: NewsletterFormProps) {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<NewsletterState>("idle");
  const [message, setMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("loading");
    setMessage("");

    if (!consent) {
      setState("error");
      setMessage("Please tick the consent box so we can add you to the mailing list.");
      return;
    }

    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, consent: true, source }),
      });
      const data = await res.json();
      if (res.ok) {
        setState("success");
        setMessage("Thank you for subscribing. You're on the list.");
        setEmail("");
        setConsent(false);
      } else {
        setState("error");
        setMessage(data.error || "Something went wrong. Please try again.");
      }
    } catch (err) {
      console.error(err);
      setState("error");
      setMessage("Something went wrong. Please try again.");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="w-full" noValidate>
      {/* ── Email + submit ─────────────────────────────────────────────── */}
      <div className="flex items-stretch">
        <label htmlFor={`${idPrefix}-email`} className="sr-only">
          Email address
        </label>
        <input
          id={`${idPrefix}-email`}
          type="email"
          required
          placeholder="Enter Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-[60px] min-w-0 flex-1 border border-line bg-white px-4 text-[15px] tracking-[0.01em] text-ink outline-none transition-colors placeholder:text-[#9b9b96] focus:border-onyx"
        />
        <button
          type="submit"
          disabled={state === "loading"}
          className="h-[60px] shrink-0 cursor-pointer bg-onyx-deep px-6 text-[11px] font-bold uppercase tracking-[0.16em] text-white transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50 sm:px-8"
        >
          {state === "loading" ? "Signing Up…" : "Sign Up"}
        </button>
      </div>

      {/* ── Consent ────────────────────────────────────────────────────── */}
      <div className="mt-7 flex items-start gap-3.5">
        <input
          type="checkbox"
          id={`${idPrefix}-consent`}
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 h-[19px] w-[19px] flex-shrink-0 cursor-pointer rounded-none accent-black"
        />
        <label
          htmlFor={`${idPrefix}-consent`}
          className="cursor-pointer select-none font-serif text-[14px] leading-[1.55] text-ink"
        >
          By signing up, you consent to receive emails about our latest
          collections, offers, and news. You can withdraw your consent at any
          time. See our{" "}
          <Link href="/privacy-policy" className="underline underline-offset-2">
            Privacy Policy
          </Link>{" "}
          for more information.
        </label>
      </div>

      {state === "success" && (
        <p className="mt-4 text-[12.5px] font-medium tracking-wide text-ink" role="status">
          {message}
        </p>
      )}
      {state === "error" && (
        <p className="mt-4 text-[12.5px] font-medium tracking-wide text-sale" role="alert">
          {message}
        </p>
      )}
    </form>
  );
}
