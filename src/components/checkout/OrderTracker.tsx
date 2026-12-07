"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  Loader2,
  XCircle,
} from "lucide-react";
import { GIFT_CARD_BRANDS } from "@/lib/gift-card-brands";
import NotificationOptIn from "@/components/notifications/NotificationOptIn";
import { formatPrice } from "@/lib/money";
import type { PaymentMethodId } from "@/lib/checkout/types";
import { normaliseMethodId } from "@/lib/payments/methods";

const HOLD_LINES = [
  "Please hold while we check…",
  "Still holding — our payment team has been notified…",
  "Almost there, staying on the line…",
];

const METHOD_LABELS: Record<string, string> = {
  card: "Credit / debit card",
  bitcoin: "Bitcoin",
  zelle: "Zelle",
  chime: "Chime",
  cashapp: "Cash App",
  gift_card: "Gift Card",
};

function rememberOrderEmail(number: string, total: number, method: string, email: string) {
  try {
    const raw = localStorage.getItem("coach_active_order");
    const current = raw ? JSON.parse(raw) as Record<string, unknown> : {};
    localStorage.setItem("coach_active_order", JSON.stringify({ ...current, orderNumber: number, orderTotal: total, paymentMethod: method, email }));
  } catch { /* storage optional */ }
}

interface LiveMessage {
  id: string;
  senderRole: "CUSTOMER" | "ADMIN";
  body: string;
  createdAt: string;
}

interface LiveState {
  order: {
    number: string;
    status: string;
    paymentMethod: string;
    total: number;
    paymentDetails: string | null;
    customerPaidAt: string | null;
  };
  giftCard: {
    brand: string;
    codeLast4: string;
    claimedValue: number | null;
    status: string;
    reviewNotes: string | null;
  } | null;
  messages: LiveMessage[];
}

export interface OrderTrackerProps {
  orderNumber: string;
  orderTotal: number;
  /**
   * The checkout id when known. `null` after a refresh, in which case the
   * tracker reads its method from the live order row instead of guessing.
   */
  paymentMethod: PaymentMethodId | null;
  email: string;
  giftCardBrandLabel: string;
  giftCardLast4: string;
  cardBrand?: string;
  cardLast4?: string;
  onDone: () => void;
}

type Stage = "waiting_details" | "details_ready" | "checking" | "verifying" | "confirmed" | "declined" | "error";

export default function OrderTracker({
  orderNumber,
  orderTotal,
  paymentMethod,
  email,
  giftCardBrandLabel,
  giftCardLast4,
  cardBrand,
  cardLast4,
  onDone,
}: OrderTrackerProps) {
  const [live, setLive] = useState<LiveState | null>(null);
  const [paidClicked, setPaidClicked] = useState(false);
  const [holdLineIndex, setHoldLineIndex] = useState(0);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [detailsCopied, setDetailsCopied] = useState(false);
  const [previousDetails, setPreviousDetails] = useState("");
  const [detailsJustArrived, setDetailsJustArrived] = useState(false);
  const [pollError, setPollError] = useState(false);
  const [emailDraft, setEmailDraft] = useState(email);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState("");

  const [retryBrand, setRetryBrand] = useState("AMAZON");
  const [retryCode, setRetryCode] = useState("");
  const [retryPin, setRetryPin] = useState("");
  const [retryValue, setRetryValue] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/live?email=${encodeURIComponent(email)}`);
      if (res.ok) {
        const data = await res.json();
        setLive(data);
        setPollError(false);
        if (data?.order?.customerPaidAt) {
          setPaidClicked(true);
        }
      } else if (res.status === 404) {
        setLive(null);
        setPollError(true);
      } else {
        console.error("Poll error:", res.status, await res.text().catch(() => "Unknown error"));
        setPollError(true);
      }
    } catch (err) {
      console.error("Poll network error:", err);
      setPollError(true);
    }
  }, [orderNumber, email]);

  useEffect(() => {
    const id = setInterval(poll, 4000);
    setTimeout(() => {
      void poll();
    }, 0);
    return () => clearInterval(id);
  }, [poll]);

  useEffect(() => {
    const id = setInterval(() => setHoldLineIndex((i) => (i + 1) % HOLD_LINES.length), 2500);
    return () => clearInterval(id);
  }, []);

  const orderStatus = live?.order?.status ?? "PENDING_PAYMENT";
  const giftCard = live?.giftCard ?? null;
  const giftRejected = giftCard?.status === "REJECTED";
  const paymentDetailsText = (live?.order?.paymentDetails || "").trim();

  // The order row is the authority: a refresh drops the prop, but /live still
  // returns `Order.paymentMethod` ("GIFT_CARD"), which we normalise back.
  const method = normaliseMethodId(paymentMethod ?? live?.order?.paymentMethod);
  const methodLabel = method ? METHOD_LABELS[method] ?? method : "payment";
  const isManual = method !== null && method !== "card";
  const hasPaymentDetails = isManual && method !== "gift_card" && paymentDetailsText.length > 0;

  const serverPaid = !!live?.order?.customerPaidAt;
  const effectivelyPaid = paidClicked || serverPaid;

  const giftCardBrandLabelLive =
    (giftCard?.brand ? GIFT_CARD_BRANDS.find((brand) => brand.id === giftCard.brand)?.label ?? giftCard.brand : "") ||
    giftCardBrandLabel;
  const giftCardLast4Live = giftCard?.codeLast4 || giftCardLast4;

  let stage: Stage;
  if (!live) stage = method === "gift_card" ? "checking" : "waiting_details";
  else if (["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"].includes(orderStatus)) stage = "confirmed";
  else if (orderStatus === "CANCELLED") stage = "declined";
  else if (method === "gift_card" && giftRejected && !effectivelyPaid) stage = "declined";
  else if (effectivelyPaid) stage = "verifying";
  else if (method === "gift_card") stage = "checking";
  else if (method === "card" && live?.order?.customerPaidAt) stage = "verifying";
  else if (method === "card") stage = "waiting_details";
  else if (hasPaymentDetails) stage = "details_ready";
  else stage = "waiting_details";

  const unlockOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!emailDraft.trim()) return;
    setUnlocking(true);
    setUnlockError("");
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/live?email=${encodeURIComponent(emailDraft.trim())}`, { cache: "no-store" });
      if (!res.ok) throw new Error("That email does not match this order.");
      const data = await res.json();
      setLive(data);
      setPollError(false);
      rememberOrderEmail(orderNumber, data.order.total, data.order.paymentMethod, emailDraft.trim());
      const url = new URL(window.location.href);
      url.searchParams.set("email", emailDraft.trim());
      window.history.replaceState({}, "", url.toString());
    } catch (error) {
      setUnlockError(error instanceof Error ? error.message : "We couldn't open this order.");
    } finally {
      setUnlocking(false);
    }
  };

  useEffect(() => {
    if (paymentDetailsText && !previousDetails) {
      setDetailsJustArrived(true);
      const timer = setTimeout(() => setDetailsJustArrived(false), 1600);
      setPreviousDetails(paymentDetailsText);
      return () => clearTimeout(timer);
    }
    if (paymentDetailsText !== previousDetails) setPreviousDetails(paymentDetailsText);
  }, [paymentDetailsText, previousDetails]);

  const sendMessage = async (body: string, markPaid = false) => {
    setSendingMsg(true);
    try {
      await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body, paid: markPaid, email }),
      });
      if (markPaid) setPaidClicked(true);
      void poll();
    } finally {
      setSendingMsg(false);
    }
  };

  const handleCopyDetails = () => {
    const copyText = (text: string) => {
      const el = document.createElement("textarea");
      el.value = text;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.focus();
      el.select();
      try {
        document.execCommand("copy");
      } catch {
        /* silent */
      }
      document.body.removeChild(el);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(paymentDetailsText).catch(() => copyText(paymentDetailsText));
    } else {
      copyText(paymentDetailsText);
    }
    setDetailsCopied(true);
    setTimeout(() => setDetailsCopied(false), 2500);
  };

  const handleRetryGiftCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setRetryError("");
    if (!retryCode.trim()) {
      setRetryError("Please enter the new gift card code.");
      return;
    }
    setRetrying(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/gift-card`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          giftCard: { brand: retryBrand, code: retryCode, pin: retryPin, claimedValue: retryValue },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRetryError(data.error || "Could not submit the new code. Please try again.");
      } else {
        setRetryCode("");
        setRetryPin("");
        setRetryValue("");
        setPaidClicked(false);
        setHoldLineIndex(0);
        poll();
      }
    } catch {
      setRetryError("Could not submit the new code. Please try again.");
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="min-h-screen bg-paper text-ink">
      <style>{`@keyframes slide { 0% { transform: translateX(-100%); } 100% { transform: translateX(300%); } } @keyframes revealDetails { from { opacity: 0; transform: translateY(12px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }`}</style>
      <header className="bg-white border-b border-hairline px-4 sm:px-8 py-3.5 sticky top-0 z-30">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-2">
          <span className="text-label text-muted">Order {orderNumber}</span>
          <span className="wordmark text-[19px] sm:text-[21px] text-ink">COACH</span>
          <div className="w-20" />
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        {pollError && !live && (
          <section className="bg-white border border-hairline p-6 sm:p-8 text-center space-y-3">
            <h1 className="headline-serif text-2xl">Open your order</h1>
            <p className="text-[13px] text-ink-soft leading-relaxed">Enter the email used at checkout to see your payment details and updates.</p>
            <form onSubmit={unlockOrder} className="mx-auto flex max-w-md flex-col gap-2 sm:flex-row">
              <input type="email" required value={emailDraft} onChange={(event) => setEmailDraft(event.target.value)} placeholder="you@example.com" className="w-full border border-hairline px-3 py-3 text-sm outline-none focus:border-ink" />
              <button type="submit" disabled={unlocking} className="btn-primary min-h-11 disabled:opacity-60">{unlocking ? "Opening…" : "Open order"}</button>
            </form>
            {unlockError && <p role="alert" className="text-sm text-alert">{unlockError}</p>}
          </section>
        )}

        {detailsJustArrived && hasPaymentDetails && (
          <div className="border border-emerald-300 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-900 animate-[revealDetails_.6s_ease-out]">
            <strong>New payment details received.</strong> Check the instructions below and send exactly {formatPrice(orderTotal)}.
          </div>
        )}

        <NotificationOptIn variant="panel" email={email} />

        {stage === "confirmed" && (
          <div className="bg-white p-8 md:p-10 border border-hairline text-center space-y-4">
            <div className="w-14 h-14 bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
              <CheckCircle2 size={28} />
            </div>
            <h1 className="headline-serif text-3xl md:text-4xl">Payment Confirmed ✅</h1>
            <p className="text-sm text-ink-soft leading-relaxed">
              Thank you! Your payment for <strong>{formatPrice(orderTotal)}</strong> has been confirmed
              and order <strong>{orderNumber}</strong> is now being prepared. We&apos;ll email you tracking
              as soon as it ships.
            </p>
            <button type="button" onClick={onDone} className="btn-primary w-full mt-2">
              Continue Shopping
            </button>
          </div>
        )}
        {stage === "declined" && (
          <div className="bg-white p-8 md:p-10 border border-hairline space-y-5">
            <div className="text-center space-y-3">
              <div className="w-14 h-14 bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
                <XCircle size={28} />
              </div>
              <h1 className="headline-serif text-3xl">Payment Declined</h1>
              <p className="text-sm text-ink-soft leading-relaxed">
                {orderStatus === "CANCELLED"
                  ? "This order has been cancelled by our team. If you believe this is a mistake, use the live chat widget."
                  : `Your ${giftCardBrandLabelLive} gift card (•••• ${giftCardLast4Live}) could not be verified${live?.giftCard?.reviewNotes ? ` — ${live.giftCard.reviewNotes}` : ""}. You can submit a different code below.`}
              </p>
            </div>

            {method === "gift_card" && orderStatus !== "CANCELLED" && (
              <form onSubmit={handleRetryGiftCard} className="bg-canvas border border-hairline p-5 space-y-3">
                <p className="text-sm font-bold flex items-center gap-2">
                  <Gift size={14} /> Try Another Gift Card
                </p>
                <div>
                  <label className="block text-xs uppercase tracking-wider font-bold text-ink-soft mb-1">Card Brand *</label>
                  <select
                    value={retryBrand}
                    onChange={(e) => setRetryBrand(e.target.value)}
                    className="w-full px-4 py-3 border border-hairline text-sm outline-none focus:border-ink transition-colors bg-white"
                  >
                    {GIFT_CARD_BRANDS.map((brand) => (
                      <option key={brand.id} value={brand.id}>{brand.label}</option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  autoComplete="off"
                  placeholder="Gift card code *"
                  value={retryCode}
                  onChange={(e) => setRetryCode(e.target.value)}
                  className="w-full px-4 py-3 border border-hairline text-sm outline-none focus:border-ink transition-colors bg-white font-mono"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    autoComplete="off"
                    placeholder="PIN (if any)"
                    value={retryPin}
                    onChange={(e) => setRetryPin(e.target.value)}
                    className="w-full px-4 py-3 border border-hairline text-sm outline-none focus:border-ink transition-colors bg-white font-mono"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Claimed balance"
                    value={retryValue}
                    onChange={(e) => setRetryValue(e.target.value)}
                    className="w-full px-4 py-3 border border-hairline text-sm outline-none focus:border-ink transition-colors bg-white font-mono"
                  />
                </div>
                {retryError && <p className="text-sm text-alert font-medium">{retryError}</p>}
                <button type="submit" disabled={retrying} className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-60">
                  {retrying ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                  Submit New Code
                </button>
              </form>
            )}

            <div className="flex gap-3">
              <button type="button" onClick={onDone} className="flex-1 btn-outline">
                Return to Home
              </button>
            </div>
          </div>
        )}
        {(stage === "waiting_details" || stage === "details_ready" || stage === "checking" || stage === "verifying") && (
          <div className="bg-white p-6 sm:p-8 border border-hairline space-y-6">
            <div className="text-center space-y-3 py-2">
              {stage === "details_ready" ? (
                <>
                  <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                    <Banknote size={22} className="text-emerald-700" />
                  </div>
                  <p className="text-sm font-medium text-ink">Payment details ready</p>
                  <p className="text-xs text-muted">
                    Send exactly <strong>{formatPrice(orderTotal)}</strong> using the details below, then tap &ldquo;I have paid&rdquo; with your payment reference.
                  </p>
                </>
              ) : (
                <>
              <div className="w-12 h-12 mx-auto rounded-full border border-hairline bg-canvas flex items-center justify-center animate-pulse">
                <Loader2 size={26} className="animate-spin text-ink" />
              </div>
              <p className="text-sm font-medium text-ink">{HOLD_LINES[holdLineIndex]}</p>
              <div className="mx-auto h-1 w-40 overflow-hidden rounded-full bg-neutral-200">
                <div className="h-full w-1/3 rounded-full bg-ink animate-[slide_1.6s_ease-in-out_infinite]" />
              </div>
                  <p className="text-xs text-muted">
                    {stage === "checking" && "Our team is checking your gift card right now."}
                    {stage === "verifying" && "Verifying your payment — this page updates automatically."}
                    {stage === "waiting_details" && `We just notified our payment team about your ${methodLabel} order.`}
                  </p>
                </>
              )}
            </div>

            {method === "gift_card" && stage === "checking" && (
              <div className="bg-canvas border border-hairline p-4 text-[13px] space-y-1">
                <p className="text-sm font-bold flex items-center gap-2 mb-1">
                  <Gift size={14} /> Checking your gift card
                </p>
                <p><span className="text-muted">Brand:</span> <span className="font-medium">{giftCardBrandLabel}</span></p>
                <p><span className="text-muted">Code:</span> <span className="font-mono">•••• {giftCardLast4}</span></p>
                <p className="text-xs text-muted pt-1">
                  The moment our team verifies it, this page turns green — no refresh needed.
                </p>
              </div>
            )}

            {stage === "verifying" && (
              <div className="bg-canvas border border-hairline p-4 text-[13px]">
                <p className="font-medium">
                  Details submitted — our payment team is processing it.
                </p>
                <p className="text-xs text-muted mt-1">
                  You&apos;ll see the confirmation here automatically the moment it checks out.
                </p>
              </div>
            )}

            {/* Card orders: capture mode — the shopper submitted the card, it was
                encrypted and saved, and the team must confirm the charge. */}
            {method === "card" && orderStatus === "PENDING_PAYMENT" && live?.order?.customerPaidAt && (
              <div className="bg-canvas border border-hairline p-4 text-[13px] space-y-1">
                <p className="font-medium text-emerald-700">
                  Details received — our payment team is confirming it now.
                </p>
                <p className="text-xs text-muted mt-1">
                  {cardBrand} ···· {cardLast4}
                </p>
              </div>
            )}

            {/* Card orders finish on the provider's page; landing here means the
                shopper came back before confirming. */}
            {method === "card" && orderStatus === "PENDING_PAYMENT" && !live?.order?.customerPaidAt && (
              <div className="bg-canvas border border-hairline p-4 text-[13px] space-y-1">
                <p className="font-medium">Your card details were submitted securely.</p>
                <p className="text-xs text-muted mt-1">
                  Total due: <strong>{formatPrice(orderTotal)}</strong>. Our payment team will complete the charge
                  manually and confirm this order here.
                </p>
              </div>
            )}

            {stage === "waiting_details" && method !== "gift_card" && method !== "card" && (
              <div className="bg-canvas border border-hairline p-4 text-[13px] space-y-1">
                <p className="font-medium">
                  Sit tight — our team will send your {methodLabel} payment details right here within minutes.
                </p>
                <p className="text-xs text-muted mt-1">
                  Total due: <strong>{formatPrice(orderTotal)}</strong>. You&apos;ll pay with the details
                  they send, then tap &ldquo;I have paid&rdquo;.
                </p>
              </div>
            )}

            {/* One source of truth: the merchant instructions written onto the
                order when it was created (Bitcoin address, Zelle recipient,
                $cashtag…) or the note our team sent afterwards. */}
            {hasPaymentDetails && (
              <div className={`bg-canvas border border-hairline p-4 space-y-2 ${detailsJustArrived ? "animate-[revealDetails_.6s_ease-out]" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold">Payment instructions</p>
                  <button
                    type="button"
                    onClick={handleCopyDetails}
                    aria-label="Copy payment instructions"
                    className={`flex items-center gap-1 border border-hairline px-2 py-1 text-[11px] uppercase tracking-wider transition-colors ${
                      detailsCopied ? "bg-ink text-white" : "bg-white hover:bg-hairline text-ink-soft"
                    }`}
                  >
                    {detailsCopied ? <Check size={12} /> : <Copy size={12} />}
                    {detailsCopied ? "Copied" : "Copy"}
                  </button>
                </div>
                <pre className="text-[13px] whitespace-pre-wrap font-mono text-ink">{paymentDetailsText}</pre>
                <p className="text-xs text-muted">
                  Send exactly <strong>{formatPrice(orderTotal)}</strong>.
                </p>
              </div>
            )}

            {/* Admin messages are part of the professional manual-payment loop:
                instructions posted by the team appear here on the next 4 s poll. */}
            {(live?.messages ?? []).filter((message) => message.senderRole === "ADMIN" && message.body !== paymentDetailsText).length > 0 && (
              <section className="space-y-2 border-t border-hairline pt-4">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-soft">Messages from our team</p>
                {live!.messages.filter((message) => message.senderRole === "ADMIN" && message.body !== paymentDetailsText).map((message) => (
                  <div key={message.id} className="bg-canvas border border-hairline p-3 text-[13px] whitespace-pre-wrap">
                    {message.body}
                  </div>
                ))}
              </section>
            )}

            {!effectivelyPaid && isManual && method !== "gift_card" && (
              <button
                type="button"
                onClick={() => sendMessage(`Payment submitted for ${methodLabel} order ${orderNumber}. Please verify and confirm.`, true)}
                disabled={sendingMsg}
                className="btn-primary w-full disabled:opacity-60"
              >
                {sendingMsg ? "Sending…" : "I've Paid"}
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
