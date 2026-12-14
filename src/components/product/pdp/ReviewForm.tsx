"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";

/**
 * Review submission.
 *
 * `Review` rows are the only rating source the product JSON-LD trusts, so this
 * form is what eventually puts `aggregateRating` on the page. Kept deliberately
 * plain: name, stars, text. The worker sends the post-delivery email that
 * lands people here.
 */
export default function ReviewForm({ productId }: { productId: string }) {
  const router = useRouter();
  const [author, setAuthor] = useState("");
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState("sending");
    setMessage("");

    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, author, rating, body }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        status?: string;
      };

      if (!response.ok) {
        setState("error");
        setMessage(data.error ?? "Could not save your review.");
        return;
      }

      setState("done");
      // New reviews wait for moderation before they can appear in the rating.
      setMessage(
        data.message ??
          "Thank you — your review is waiting for moderation before it appears.",
      );
      setAuthor("");
      setBody("");
      // The product page is force-dynamic; refreshing picks up an approval
      // that happened while this form was open.
      router.refresh();
    } catch {
      setState("error");
      setMessage("Network error — try again in a moment.");
    }
  }

  return (
    <form
      onSubmit={submit}
      id="write-review"
      className="mt-8 border border-hairline bg-white p-5 sm:p-6"
    >
      <h3 className="text-label text-ink">Write a review</h3>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
        Bought it? Say how it wears. First name and the star rating are enough.
      </p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <label htmlFor="review-author" className="sr-only">
            Your name
          </label>
          <input
            id="review-author"
            required
            value={author}
            onChange={(event) => setAuthor(event.target.value)}
            placeholder="First name"
            className="h-10 w-full border border-hairline bg-white px-3 text-[13px] text-ink outline-none focus:border-ink"
          />
        </div>

        <fieldset className="flex items-center gap-1" aria-label="Rating">
          <legend className="sr-only">Rating</legend>
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setRating(star)}
              aria-label={`${star} star${star === 1 ? "" : "s"}`}
              aria-pressed={rating === star}
              className="cursor-pointer p-1"
            >
              <Star
                className={`h-4 w-4 ${star <= rating ? "fill-ink text-ink" : "text-hairline"}`}
                strokeWidth={1.25}
              />
            </button>
          ))}
        </fieldset>
      </div>

      <label htmlFor="review-body" className="sr-only">
        Your review
      </label>
      <textarea
        id="review-body"
        required
        minLength={8}
        rows={3}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="How does it carry? Is the size right?"
        className="mt-3 w-full border border-hairline bg-white p-3 text-[13px] leading-relaxed text-ink outline-none focus:border-ink"
      />

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={state === "sending"}
          className="btn-primary h-10 px-6 disabled:opacity-60"
        >
          {state === "sending" ? "Saving…" : "Post review"}
        </button>
        {message ? (
          <p
            className={`text-[11.5px] ${state === "error" ? "text-sale" : "text-ink"}`}
            role={state === "error" ? "alert" : "status"}
            aria-live="polite"
          >
            {message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
