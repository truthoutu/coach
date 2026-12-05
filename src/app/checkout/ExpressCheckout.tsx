import React from "react";

export default function ExpressCheckout({
  processing,
  onSelectDelivery,
}: {
  processing?: boolean;
  onSelectDelivery?: () => void;
}) {
  return (
    <section className="mt-8 border-b border-hairline pb-8">
      <div className="bg-canvas border border-hairline py-6 px-4 sm:px-6 lg:px-8">
        <h2 className="text-label text-ink mb-4">Express checkout</h2>
        <button
          type="button"
          disabled={processing}
          className="w-full flex items-center justify-center gap-2 border border-hairline bg-white px-4 py-3 text-[13px] font-medium text-ink disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <svg
            className="h-5 w-5"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path fill="#4285F4" d="M22 5.6c-1.1-2.5-3.5-4.1-6.3-4.6V1c-3.1.3-5.6 2.8-5.6 5.9 0 1.6.4 3.2 1.2 4.4-2 0-3.6-.9-4.6-2.3C4.1 7.6 2 10.1 2 13c0 3.3 3 5.9 6.6 5.9 1.5 0 2.9-.3 4.1-.8C11.2 19.2 13 20 14.8 20c4.4 0 7.9-2.8 7.9-6.3v-2.1c0-2-1-3.8-2.7-5z" />
            <path fill="#34A853" d="M11 13c-.6 0-1-.4-1.1-.9l-.9-3c-.1-.3 0-.7.2-.9s.7-.2 1 .1l.8 2.4c.1.3.1.7-.1 1-.1.2-.3.3-.5.2l-2-1.2c-.3-.1-.5-.1-.7.1-.2.3-.1.7.1 1l1.8 3.2c.1.3.4.5.7.5.3 0 .5-.1.7-.3l.2-.7c.1-.3.1-.7-.1-1l-.7-2.2c-.1-.3 0-.7.3-.9.3-.2.7-.1 1 .1l.6 1.7c.1.4.5.6.9.4s.6-.3.7-.7l1-2.8c.1-.4-.1-.8-.4-1m-4.3-2c-.6 0-1-.4-1-1s.4-1 1-1 1 .4 1 1-.4 1-1 1" />
            <path fill="#FBBC05" d="M14.8 7c-.1-.2-.2-.5-.4-.6l-2.3-1.1c-.5-.2-1.1-.2-1.6.2s-.8.8-.8 1.4c0 .3.1.7.4.9l1.7 1.6c.2.2.5.3.7.2s.5-.3.6-.5l.1-.2 1-1c.2-.1.3-.5.2-.8M17 14.8c-.1 0-.3-.1-.4-.2l-1.5-1.5c-.3-.3-.4-.8-.2-1.3s.5-.8 1-.8h1c.3 0 .7.2.8.5.1.3.1.7-.1 1l-1.4 1.5c-.2.2-.5.3-.7.2m-1.6-3.2c-.1-.1-.2-.2-.4-.2s-.3 0-.4.1l-1.6 1.6c-.2.2-.3.5-.2.8.1.2.3.3.6.2l1.4-1.4c.2-.2.2-.6.1-.9-.1-.2-.4-.3-.6-.2z" />
            <path fill="#EA4335" d="M15 15c-.3 0-.6-.1-.8-.3l-1.7-1.7c-.5-.5-.5-1.3 0-1.8s1.3-.5 1.8 0l1.5 1.5c.3.3.3.8 0 1.1-.2.3-.5.5-.8.5z" />
          </svg>
          Google Pay
        </button>
        {processing && (
          <p className="text-[11px] text-muted mt-3">Processing your payment…</p>
        )}
      </div>
    </section>
  );
}