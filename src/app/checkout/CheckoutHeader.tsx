import React from "react";
import Link from "next/link";
import LocaleSelector from "@/components/layout/LocaleSelector";

export default function CheckoutHeader({
  config,
  quote,
  processing,
  error,
  fieldErrors,
  onSubmit,
}: {
  config?: any;
  quote?: any;
  processing?: boolean;
  error?: string | null;
  fieldErrors?: Record<string, string>;
  onSubmit?: () => void;
}) {
  return (
    <header className="border-b border-hairline bg-white py-4 px-5 sm:px-8 lg:px-12 sticky top-0 z-40">
      <div className="flex items-center justify-between">
        <div className="flex items-center justify-center flex-1">
          <Link href="/" className="wordmark text-[20px] font-semibold tracking-[0.32em] text-ink">
            COACH
          </Link>
        </div>
        <div className="flex items-center">
          <LocaleSelector variant="header" align="right" />
        </div>
      </div>
    </header>
  );
}