import Link from "next/link";

const ICON_CLASS =
  "relative inline-flex items-center justify-center p-0.5 transition-transform " +
  "duration-150 ease-out hover:opacity-70 active:scale-95";

/**
 * Bag icon + count. The bag is drawn inline (rounded body with the handle
 * arching above it, as in the reference header) and the count sits inside the
 * body, appearing only once the bag is non-empty.
 *
 * `onOpen` turns the icon into the trigger for the slide-in `CartDrawer`;
 * without it the icon stays a plain link to `/cart`. `tone="dark"` is for the
 * charcoal brand bar, `light` for white surfaces.
 */
export default function ShoppingBagButton({
  count,
  tone = "light",
  onOpen,
  className = "",
}: {
  count: number;
  tone?: "light" | "dark";
  onOpen?: () => void;
  className?: string;
}) {
  const label = `Shopping bag, ${count} ${count === 1 ? "item" : "items"}`;

  const icon = (
    <>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-[22px] w-[22px] lg:h-[24px] lg:w-[24px]"
      >
        <path d="M5.5 9h13a.9.9 0 0 1 .9.9v9.5a1.6 1.6 0 0 1-1.6 1.6H6.2a1.6 1.6 0 0 1-1.6-1.6V9.9a.9.9 0 0 1 .9-.9Z" />
        <path d="M9 9V6.6a3 3 0 0 1 6 0V9" />
      </svg>
      <span
        aria-hidden="true"
        className={`absolute left-1/2 top-[62%] -translate-x-1/2 -translate-y-1/2 text-[8px] font-semibold leading-none tabular-nums ${
          tone === "dark" ? "text-white" : "text-ink"
        }`}
      >
        {count}
      </span>
    </>
  );

  if (onOpen) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={label}
        aria-haspopup="dialog"
        className={`${ICON_CLASS} ${className}`}
      >
        {icon}
      </button>
    );
  }

  return (
    <Link href="/cart" aria-label={label} className={`${ICON_CLASS} ${className}`}>
      {icon}
    </Link>
  );
}
