export type ReviewSource = "customer" | "sample";

export interface ProductReview {
  id: string;
  author: string;
  /** ISO date (`2026-11-18`). Rendered with `Intl.DateTimeFormat`. */
  date: string;
  /** Whole stars, 1–5. */
  rating: number;
  title: string;
  body: string;
  /** True only for a purchase we can actually trace to an order. */
  verifiedPurchase: boolean;
  source: ReviewSource;
  /** The shopping context the reviewer picked — drives the filter chips. */
  useCase: string;
  helpful: number;
  notHelpful: number;
}

export interface ReviewBucket {
  stars: number;
  count: number;
  /** 0–100, rounded — width of the distribution bar. */
  percent: number;
}

export interface ReviewSummary {
  /** Mean rating, one decimal. `0` when there is nothing to average. */
  average: number;
  count: number;
  verifiedCount: number;
  /** Five buckets, 5 stars first, including empty ones. */
  distribution: ReviewBucket[];
  /** True while the list is sample content and must be disclosed as such. */
  isDemonstration: boolean;
}

/** Use-case chips shown above the review list, in reference order. */
export const REVIEW_USE_CASES = ["Everyday", "Work", "Evening", "Travel"] as const;

export type ReviewSort = "recent" | "highest" | "lowest" | "helpful";

export const REVIEW_SORT_OPTIONS: { value: ReviewSort; label: string }[] = [
  { value: "recent", label: "Most Recent" },
  { value: "highest", label: "Highest Rating" },
  { value: "lowest", label: "Lowest Rating" },
  { value: "helpful", label: "Most Helpful" },
];


/** No customer review source is configured for the current catalogue. */
export function getProductReviews(): ProductReview[] {
  return [];
}

export function summariseReviews(reviews: ProductReview[]): ReviewSummary {
  const count = reviews.length;
  const distribution = [5, 4, 3, 2, 1].map((stars) => {
    const bucket = reviews.filter((review) => review.rating === stars).length;
    return {
      stars,
      count: bucket,
      percent: count === 0 ? 0 : Math.round((bucket / count) * 100),
    };
  });

  return {
    average:
      count === 0
        ? 0
        : Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / count) * 10) / 10,
    count,
    verifiedCount: reviews.filter((r) => r.verifiedPurchase).length,
    distribution,
    isDemonstration: reviews.some((r) => r.source === "sample"),
  };
}
