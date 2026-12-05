"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ThumbsDown, ThumbsUp } from "lucide-react";
import StarRating from "./StarRating";
import {
  REVIEW_SORT_OPTIONS,
  REVIEW_USE_CASES,
  type ProductReview,
  type ReviewSort,
  type ReviewSummary,
} from "@/lib/reviews";

/** Fixed locale + UTC so server and client markup always agree. */
const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatReviewDate(iso: string): string {
  return dateFormatter.format(new Date(`${iso}T12:00:00Z`));
}

type Vote = "helpful" | "notHelpful";

/** Pill used for the use-case filters. */
function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3.5 py-2 text-[11.5px] transition-colors ${
        active
          ? "border-ink bg-ink text-white"
          : "border-hairline text-ink hover:border-ink"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Reviews interface.
 *
 * Reads reviews handed down by the server component (see `src/lib/reviews.ts`);
 * it never fetches and never invents numbers. When the list is sample content
 * the section says so, and the "Verified Purchase" badge is reserved for rows
 * whose `verifiedPurchase` flag came from a real order.
 */
export default function ProductReviews({
  reviews,
  summary,
}: {
  reviews: ProductReview[];
  summary: ReviewSummary;
}) {
  const [sort, setSort] = useState<ReviewSort>("recent");
  const [ratingFilter, setRatingFilter] = useState(0);
  const [useCase, setUseCase] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [votes, setVotes] = useState<Record<string, Vote>>({});

  const filtered = useMemo(() => {
    const list = reviews.filter(
      (review) =>
        (ratingFilter === 0 || review.rating === ratingFilter) &&
        (!useCase || review.useCase === useCase)
    );
    const sorted = [...list];
    if (sort === "highest") {
      sorted.sort((a, b) => b.rating - a.rating || b.date.localeCompare(a.date));
    } else if (sort === "lowest") {
      sorted.sort((a, b) => a.rating - b.rating || b.date.localeCompare(a.date));
    } else if (sort === "helpful") {
      sorted.sort((a, b) => b.helpful - a.helpful || b.date.localeCompare(a.date));
    } else {
      sorted.sort((a, b) => b.date.localeCompare(a.date));
    }
    return sorted;
  }, [reviews, ratingFilter, useCase, sort]);

  const visible = showAll ? filtered : filtered.slice(0, 3);
  const isEmpty = reviews.length === 0;

  return (
    <section
      id="reviews"
      aria-labelledby="reviews-heading"
      className="scroll-mt-[130px] border-t border-line bg-shop py-12 lg:py-16"
    >
      <div className="mx-auto w-full max-w-[1100px] px-4 sm:px-7 lg:px-10">
        <h2
          id="reviews-heading"
          className="text-[25px] font-bold leading-[1.1] tracking-[-0.01em] text-ink sm:text-[30px]"
        >
          Reviews
        </h2>

        {summary.isDemonstration && (
          <p className="mt-3 border border-line bg-[#f7f6f2] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-ink-soft">
            <span className="font-semibold uppercase tracking-[0.1em] text-ink">
              Sample content.
            </span>{" "}
            These reviews are demonstration data supplied with the storefront,
            not verified customer feedback.
          </p>
        )}

        {isEmpty ? (
          <div className="mt-5">
            <p className="text-[15px] text-ink">No customer reviews yet.</p>
            <Link
              href="/feedback"
              className="mt-4 inline-block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink underline underline-offset-4"
            >
              Share your feedback
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-6 grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-12">
              <div className="flex items-end gap-4 sm:block">
                <p className="text-[52px] font-bold leading-none text-ink sm:text-[58px]">
                  {summary.average.toFixed(1)}
                </p>
                <div className="pb-1.5 sm:pb-0 sm:pt-2">
                  <StarRating value={summary.average} size={15} />
                  <p className="mt-1.5 text-[12px] text-muted">
                    Based on {summary.count}{" "}
                    {summary.count === 1 ? "review" : "reviews"}
                  </p>
                  {/* Review verification: state only what the data supports. */}
                  <p className="mt-1 text-[11px] leading-snug text-muted">
                    {summary.verifiedCount > 0
                      ? `${summary.verifiedCount} from verified ${
                          summary.verifiedCount === 1 ? "purchase" : "purchases"
                        }`
                      : summary.isDemonstration
                        ? "Verified badges are reserved for confirmed orders."
                        : "No verified purchases yet."}
                  </p>

                </div>
              </div>

              <ul className="space-y-1.5">
                {summary.distribution.map((bucket) => (
                  <li key={bucket.stars} className="flex items-center gap-2.5">
                    <span className="w-[38px] shrink-0 text-[11px] text-muted">
                      {bucket.stars} star
                    </span>
                    <span className="h-[6px] flex-1 overflow-hidden rounded-full bg-[#e2e1dc]">
                      <span
                        className="block h-full rounded-full bg-ink"
                        style={{ width: `${bucket.percent}%` }}
                      />
                    </span>
                    <span className="w-6 shrink-0 text-right text-[11px] tabular-nums text-muted">
                      {bucket.count}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* ── Sort / filter ──────────────────────────────────────────── */}
            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <label htmlFor="review-sort" className="sr-only">
                  Sort reviews by
                </label>
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Sort By
                </span>
                <select
                  id="review-sort"
                  value={sort}
                  onChange={(event) => setSort(event.target.value as ReviewSort)}
                  className="h-11 w-full cursor-pointer appearance-none rounded-[2px] border border-hairline bg-white pl-[78px] pr-9 text-[12.5px] text-ink outline-none focus:border-ink"
                >
                  {REVIEW_SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </div>

              <div className="relative flex-1">
                <label htmlFor="review-filter" className="sr-only">
                  Filter reviews by rating
                </label>
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Filter By
                </span>
                <select
                  id="review-filter"
                  value={ratingFilter}
                  onChange={(event) => {
                    setRatingFilter(Number(event.target.value));
                    setShowAll(false);
                  }}
                  className="h-11 w-full cursor-pointer appearance-none rounded-[2px] border border-hairline bg-white pl-[82px] pr-9 text-[12.5px] text-ink outline-none focus:border-ink"
                >
                  <option value={0}>All ratings</option>
                  {[5, 4, 3, 2, 1].map((stars) => (
                    <option key={stars} value={stars}>
                      {stars} {stars === 1 ? "star" : "stars"}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </div>
            </div>

            {/* ── Use-case chips ─────────────────────────────────────────── */}
            <div className="hide-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1">
              <Chip active={useCase === null} onClick={() => setUseCase(null)}>
                All reviews
              </Chip>
              {REVIEW_USE_CASES.map((option) => (
                <Chip
                  key={option}
                  active={useCase === option}
                  onClick={() => {
                    setUseCase(useCase === option ? null : option);
                    setShowAll(false);
                  }}
                >
                  {option} ({reviews.filter((review) => review.useCase === option).length})
                </Chip>
              ))}
            </div>

            <p className="mt-4 text-[11.5px] text-muted" aria-live="polite">
              Showing {visible.length} of {filtered.length}{" "}
              {filtered.length === 1 ? "review" : "reviews"}
            </p>

            {filtered.length === 0 ? (
              <div className="mt-4 border border-hairline px-5 py-8 text-center">
                <p className="text-[13px] font-semibold text-ink">
                  No reviews match these filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setRatingFilter(0);
                    setUseCase(null);
                  }}
                  className="mt-2 cursor-pointer text-[11.5px] text-ink underline underline-offset-4"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <>
                <div className="mt-1">
                  {visible.map((review) => {
                    const vote = votes[review.id];
                    return (
                      <article
                        key={review.id}
                        className="border-b border-hairline py-6"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className="text-[13px] font-semibold text-ink">
                              {review.author}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-muted">
                              {formatReviewDate(review.date)}
                            </p>
                          </div>
                          {review.verifiedPurchase ? (
                            <span className="shrink-0 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-promo">
                              Verified Purchase
                            </span>
                          ) : review.source === "sample" ? (
                            <span className="shrink-0 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                              Sample review
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-3 flex items-center gap-2">
                          <StarRating value={review.rating} size={12} />
                          <span className="text-[10.5px] uppercase tracking-[0.1em] text-muted">
                            {review.useCase}
                          </span>
                        </div>

                        <h3 className="mt-3 text-[14px] font-semibold leading-snug text-ink">
                          {review.title}
                        </h3>
                        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
                          {review.body}
                        </p>

                        <div className="mt-4 flex items-center gap-2.5 text-[11.5px] text-muted">
                          <span className="mr-1">Helpful?</span>
                          <button
                            type="button"
                            aria-pressed={vote === "helpful"}
                            aria-label={`Mark review by ${review.author} as helpful`}
                            onClick={() =>
                              setVotes((prev) => ({ ...prev, [review.id]: "helpful" }))
                            }
                            className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1.5 transition-colors ${
                              vote === "helpful"
                                ? "border-ink text-ink"
                                : "border-hairline hover:border-ink"
                            }`}
                          >
                            <ThumbsUp className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                            <span className="tabular-nums">
                              {review.helpful + (vote === "helpful" ? 1 : 0)}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={vote === "notHelpful"}
                            aria-label={`Mark review by ${review.author} as not helpful`}
                            onClick={() =>
                              setVotes((prev) => ({ ...prev, [review.id]: "notHelpful" }))
                            }
                            className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1.5 transition-colors ${
                              vote === "notHelpful"
                                ? "border-ink text-ink"
                                : "border-hairline hover:border-ink"
                            }`}
                          >
                            <ThumbsDown className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                            <span className="tabular-nums">
                              {review.notHelpful + (vote === "notHelpful" ? 1 : 0)}
                            </span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {filtered.length > 3 && (
                  <div className="mt-6 text-center">
                    <button
                      type="button"
                      onClick={() => setShowAll((value) => !value)}
                      className="h-11 cursor-pointer rounded-[2px] border border-ink px-6 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink transition-colors hover:bg-ink hover:text-white"
                    >
                      {showAll
                        ? "Show Less"
                        : `View All Reviews (${filtered.length})`}
                    </button>
                  </div>
                )}
              </>
            )}


          </>
        )}
      </div>
    </section>
  );
}
