import React from "react";

export default function PlaceOrderButton({
  processing,
  onSubmit,
  totals,
}: {
  processing?: boolean;
  onSubmit?: () => void;
  totals?: any;
}) {
  return (
    <div className="mt-8 border-t border-hairline pt-8">
      <button
        type="button"
        onClick={onSubmit}
        disabled={!!processing || !totals}
        className="w-full flex items-center justify-center gap-2 border border-ink bg-ink text-white px-6 py-4 text-[13px] font-medium uppercase tracking-[0.16em] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {processing ? (
          <>
            <svg className="h-4 w-4 animate-spin" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M21 16l-5-5l-7 7l-5-5l5-5l5 5l7 7l5-5l-5 5z" />
            </svg>
            Processing…
          </>
        ) : (
          "Pay and Place Order"
        )}
      </button>
    </div>
  );
}