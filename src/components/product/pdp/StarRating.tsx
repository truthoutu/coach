"use client";

import { Star } from "lucide-react";

/**
 * Five-star gauge with fractional fill. The filled layer is clipped to
 * `value % 1` so a 4.3 renders as four full stars and a third of the fifth,
 * which is what the reference shows next to the aggregate score.
 */
export default function StarRating({
  value,
  size = 13,
  className = "",
}: {
  value: number;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-[2px] ${className}`}
      aria-hidden="true"
    >
      {[0, 1, 2, 3, 4].map((index) => {
        const fill = Math.max(0, Math.min(1, value - index));
        return (
          <span
            key={index}
            className="relative inline-block shrink-0"
            style={{ width: size, height: size }}
          >
            <Star
              className="absolute inset-0 text-[#d2d2d2]"
              style={{ width: size, height: size }}
              strokeWidth={1.2}
            />
            <span
              className="absolute inset-y-0 left-0 overflow-hidden"
              style={{ width: `${fill * 100}%` }}
            >
              <Star
                className="text-ink"
                style={{ width: size, height: size }}
                fill="currentColor"
                strokeWidth={0}
              />
            </span>
          </span>
        );
      })}
    </span>
  );
}
