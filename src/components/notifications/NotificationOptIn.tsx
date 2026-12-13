"use client";

import React, { useEffect, useState } from "react";
import { Bell, BellOff, Loader2, Send, ShieldAlert } from "lucide-react";
import { usePush } from "./PushProvider";

/**
 * The opt-in surface.
 *
 * Browser permission is requested by `enable()` — i.e. only after the click that
 * lands here — never on page load. Every state the flow can reach is rendered:
 * unsupported browser, missing store config, blocked permission, in-flight
 * request, success, and failure.
 */

const TOPIC_OPTIONS = [
  { id: "orders", label: "Order updates" },
  { id: "drops", label: "New arrivals" },
  { id: "editorial", label: "Journal & editorial" },
];

export interface NotificationOptInProps {
  /** "inline" is the footer row; "panel" is the full preferences block. */
  variant?: "inline" | "panel";
  /** Order email to attach to this installation (order tracker). */
  email?: string;
  className?: string;
}

export default function NotificationOptIn({
  variant = "inline",
  email,
  className = "",
}: NotificationOptInProps) {
  const push = usePush();
  const [expanded, setExpanded] = useState(false);
  const linkEmail = push?.linkEmail;

  // The tracker knows the address on the order; a browser enabled earlier from
  // the footer has none, and an order-status push is matched on that address.
  // Linking here is what makes "order updates" true for those browsers.
  useEffect(() => {
    if (variant !== "panel" || !linkEmail) return;
    void linkEmail(email);
  }, [variant, email, linkEmail]);

  // Outside the provider, or a browser/store that cannot push: render nothing
  // rather than a control that cannot work.
  if (!push || !push.available) return null;

  const { status, busy, error, notice, topics, allTopics, enable, disable, sendTest, saveTopics } = push;

  if (status === "blocked") {
    return (
      <div className={`border border-hairline p-4 ${className}`}>
        <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-ink">
          <ShieldAlert size={14} aria-hidden /> Notifications are blocked
        </p>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
          This browser is blocking notifications for this site. Open the site settings from the
          padlock in the address bar, allow notifications, then reload this page.
        </p>
      </div>
    );
  }

  const feedback = error ? (
    <p role="alert" className="mt-2 text-[12px] leading-snug text-alert">
      {error}
    </p>
  ) : notice ? (
    <p role="status" className="mt-2 text-[12px] leading-snug text-promo">
      {notice}
    </p>
  ) : null;

  const buttonLabel = busy ? "Working…" : status === "on" ? "Turn off" : "Enable notifications";

  const toggle = () => {
    if (busy) return;
    void (status === "on" ? disable() : enable(email));
  };

  if (variant === "inline") {
    return (
      <div className={className}>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <span className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-ink">
            {status === "on" ? <Bell size={14} aria-hidden /> : <BellOff size={14} aria-hidden />}
            {status === "on" ? "Notifications on" : "Get order updates & new arrivals"}
          </span>
          <button
            type="button"
            onClick={toggle}
            disabled={busy}
            aria-busy={busy}
            className="border border-ink px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink transition-colors hover:bg-ink hover:text-paper disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? <Loader2 size={13} className="mr-2 inline animate-spin" aria-hidden /> : null}
            {buttonLabel}
          </button>
        </div>
        {feedback}
      </div>
    );
  }

  return (
    <section className={`border border-hairline p-5 ${className}`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink">
            {status === "on" ? "Notifications are on" : "Enable notifications"}
          </h3>
          <p className="mt-2 max-w-prose text-[13px] leading-relaxed text-ink-soft">
            {email
              ? `Get a browser notification when the status of this order changes, and when a reply arrives.`
              : "Get a browser notification for order updates, new arrivals, and replies to your messages."}
          </p>
        </div>
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          aria-busy={busy}
          className="shrink-0 border border-ink px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink transition-colors hover:bg-ink hover:text-paper disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? <Loader2 size={13} className="mr-2 inline animate-spin" aria-hidden /> : null}
          {buttonLabel}
        </button>
      </div>

      {feedback}

      {status === "on" ? (
        <div className="mt-5 border-t border-hairline pt-4">
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink underline"
            aria-expanded={expanded}
          >
            {expanded ? "Hide preferences" : "Notification preferences"}
          </button>

          {expanded ? (
            <div className="mt-4 space-y-4">
              <p className="text-[12px] leading-relaxed text-muted">
                {allTopics
                  ? "You are receiving all announcements. Tick a box to narrow it to just that."
                  : topics.length > 0
                    ? "You are receiving only the announcements ticked below."
                    : "You are receiving no announcements. Tick a box to start."}
              </p>
              <ul className="space-y-2">
                {TOPIC_OPTIONS.map((topic) => {
                  const checked = topics.includes(topic.id);
                  return (
                    <li key={topic.id}>
                      <label className="flex cursor-pointer items-center gap-3 text-[13px] text-ink">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={busy}
                          onChange={() => {
                            const next = checked
                              ? topics.filter((entry) => entry !== topic.id)
                              : [...topics, topic.id];
                            void saveTopics(next);
                          }}
                          className="h-4 w-4 accent-black"
                        />
                        {topic.label}
                      </label>
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                onClick={() => void sendTest()}
                disabled={busy}
                className="flex items-center gap-2 border border-hairline px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink transition-colors hover:border-ink disabled:opacity-60"
              >
                <Send size={13} aria-hidden /> Send a test notification
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
