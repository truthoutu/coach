"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, Loader2, Lock, RefreshCw } from "lucide-react";
import { formatPrice } from "@/lib/money";
import { formatAddress } from "@/lib/checkout/validate";
import { useCart } from "@/context/CartContext";
import type { PricedLine } from "@/lib/checkout/types";

interface ConfirmedOrder {
  number: string;
  status: string;
  total: number;
  currency: string;
  email: string;
  customerName: string;
  items: PricedLine[];
  itemsTotal: number;
  shippingCost: number;
  discountTotal: number;
  deliveryLabel: string;
  deliveryEstimate: string;
  billing: { address: string; city: string; postalCode: string; country: string; firstName: string; lastName: string };
  delivery: { address: string; city: string; postalCode: string; country: string; firstName: string; lastName: string };
  createdAt: string;
}

type VerifyState =
  | { status: "loading" }
  | { status: "paid"; order: ConfirmedOrder }
  | { status: "review"; message: string; orderNumber: string }
  | { status: "pending"; orderNumber: string | null }
  | { status: "error"; message: string };

function ConfirmationInner() {
  const params = useSearchParams();
  const { clearCart } = useCart();
  const sessionId = params.get("session_id") ?? "";
  const provider = params.get("provider") ?? null;

  const [state, setState] = useState<VerifyState>({ status: "loading" });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const verify = async (attempt: number) => {
      const query = new URLSearchParams({ session_id: sessionId });
      if (provider) query.set("provider", provider);

      try {
        const res = await fetch(`/api/checkout/verify?${query.toString()}`, { cache: "no-store" });
        const data = (await res.json().catch(() => null)) as {
          status?: string;
          order?: ConfirmedOrder;
          orderNumber?: string | null;
          error?: string;
          message?: string;
        } | null;

        if (res.ok && data?.status === "paid" && data.order) {
          setState({ status: "paid", order: data.order });
          try {
            if (sessionStorage.getItem("coach1:checkout:source") === "bag") {
              clearCart();
              sessionStorage.removeItem("coach1:checkout:source");
            }
          } catch {
            /* ignore */
          }
          return;
        }

        if (res.ok && data?.status === "review") {
          setState({
            status: "review",
            message: data.message ?? "We're reviewing your payment.",
            orderNumber: data.orderNumber ?? "",
          });
          return;
        }

        if (res.ok && (data?.status === "open" || data?.status === "pending")) {
          if (attempt < 6) {
            setTimeout(() => void verify(attempt + 1), 1500);
            return;
          }
          setState({
            status: "pending",
            orderNumber: data?.orderNumber ?? null,
          });
          return;
        }

        setState({ status: "error", message: data?.error ?? "We couldn't verify your payment." });
      } catch {
        setState({
          status: "error",
          message: "We couldn't reach our verification service. Please contact our team.",
        });
      }
    };

    void verify(0);
  }, [sessionId, provider]);

  if (state.status === "paid") {
    return <PaidView order={state.order} />;
  }
  if (state.status === "review") {
    return <ReviewView message={state.message} orderNumber={state.orderNumber} />;
  }
  if (state.status === "pending") {
    return <PendingView orderNumber={state.orderNumber} />;
  }
  if (state.status === "loading") {
    return <LoadingView />;
  }
  return <ErrorView message={state.message} />;
}
function PaidView({ order }: { order: ConfirmedOrder }) {
  const hasDiscount = order.discountTotal > 0;
  return (
    <Shell>
      <div className="mx-auto w-full max-w-2xl space-y-8">
        <div className="border border-hairline bg-white p-6 text-center sm:p-10">
          <div className="mx-auto flex h-14 w-14 items-center justify-center border border-hairline bg-canvas">
            <CheckCircle2 className="h-7 w-7 text-ink" strokeWidth={1.25} />
          </div>
          <h1 className="headline-serif mt-5 text-3xl sm:text-4xl">Thank you, {order.customerName.split(" ")[0]}.</h1>
          <p className="mt-3 text-[13px] text-muted">
            Order status · {order.status.toLowerCase().replaceAll("_", " ")}
          </p>
          <p className="mt-4 inline-block border border-hairline px-4 py-2 text-[12px] uppercase tracking-[0.14em] text-ink">
            Order {order.number}
          </p>
        </div>

        <div className="border border-hairline bg-white p-6 sm:p-8">
          <h2 className="text-label text-ink">Order summary</h2>
          <ul className="mt-5 divide-y divide-hairline">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 py-4 first:pt-0">
                {item.image && (
                  <img
                    src={item.image}
                    alt=""
                    className="h-16 w-12 flex-shrink-0 bg-canvas object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-ink">{item.name}</p>
                  {item.colourway && <p className="text-[11px] text-muted">Colour: {item.colourway}</p>}
                  <p className="text-[11px] text-muted">Qty {item.quantity}</p>
                </div>
                <p className="text-[13px] text-ink">{formatPrice(item.lineTotal, order.currency)}</p>
              </li>
            ))}
          </ul>

          <div className="mt-4 space-y-2 border-t border-hairline pt-4 text-[13px]">
            <Row label="Subtotal" value={formatPrice(order.itemsTotal, order.currency)} />
            <Row
              label={order.deliveryLabel}
              sub={order.deliveryEstimate}
              value={
                order.shippingCost > 0 ? formatPrice(order.shippingCost, order.currency) : "Complimentary"
              }
            />
            {hasDiscount && (
              <Row label="Discount" value={`−${formatPrice(order.discountTotal, order.currency)}`} />
            )}
            <div className="flex items-baseline justify-between border-t border-hairline pt-3">
              <span className="text-label text-ink">Total</span>
              <span className="text-lg text-ink">{formatPrice(order.total, order.currency)}</span>
            </div>
          </div>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div className="border border-hairline bg-white p-6">
            <h3 className="text-label text-ink">Billing address</h3>
            <pre className="mt-3 whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-ink-soft">
              {formatAddress(order.billing)}
            </pre>
          </div>
          <div className="border border-hairline bg-white p-6">
            <h3 className="text-label text-ink">Delivery address</h3>
            <pre className="mt-3 whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-ink-soft">
              {formatAddress(order.delivery)}
            </pre>
          </div>
        </div>

        <div className="text-center">
          <Link href="/customer-care" className="btn-outline mr-3">Contact customer care</Link>
          <Link href="/" className="btn-primary">
            Continue Shopping
          </Link>
        </div>
      </div>
    </Shell>
  );
}
function ReviewView({ message, orderNumber }: { message: string; orderNumber: string }) {
  return (
    <Shell>
      <Card>
        <Clock className="h-7 w-7" strokeWidth={1.25} />
        <h1 className="headline-serif mt-4 text-3xl">Payment under review</h1>
        <p className="mt-3 text-[13px] leading-relaxed text-muted">
          {message} Order {orderNumber}.
        </p>
        <Link href="/" className="btn-outline mt-8">
          Return to Home
        </Link>
      </Card>
    </Shell>
  );
}

function PendingView({ orderNumber }: { orderNumber: string | null }) {
  return (
    <Shell>
      <Card>
        <Clock className="h-7 w-7" strokeWidth={1.25} />
        <h1 className="headline-serif mt-4 text-3xl">Payment not completed</h1>
        <p className="mt-3 text-[13px] leading-relaxed text-muted">
          Your order{orderNumber ? ` ${orderNumber}` : ""} is reserved but not yet
          paid. You can try again, or contact our team.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button type="button" onClick={() => window.location.reload()} className="btn-primary">
            <RefreshCw size={14} /> Check Again
          </button>
          <Link href="/" className="btn-outline">
            Return to Home
          </Link>
        </div>
      </Card>
    </Shell>
  );
}

function LoadingView() {
  return (
    <Shell>
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-ink" strokeWidth={1.25} />
        <p className="text-[13px] uppercase tracking-[0.16em] text-muted">
          Verifying your payment…
        </p>
      </div>
    </Shell>
  );
}

function ErrorView({ message }: { message: string }) {
  return (
    <Shell>
      <Card>
        <Lock className="h-7 w-7" strokeWidth={1.25} />
        <h1 className="headline-serif mt-4 text-3xl">We couldn't verify payment</h1>
        <p className="mt-3 text-[13px] leading-relaxed text-muted">{message}</p>
        <Link href="/" className="btn-outline mt-8">
          Return to Home
        </Link>
      </Card>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas px-4 py-10 text-ink sm:px-6">
      <div className="mx-auto mb-8 flex justify-center">
        <Link href="/" className="wordmark text-[22px] text-ink">
          COACH
        </Link>
      </div>
      {children}
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md border border-hairline bg-white p-8 text-center sm:p-12">
      <div className="mx-auto flex h-14 w-14 items-center justify-center border border-hairline bg-canvas">
        {children && null}
      </div>
      {children}
    </div>
  );
}

function Row({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-muted">
        {label}
        {sub && <span className="ml-2 text-[11px] text-muted/80">{sub}</span>}
      </span>
      <span className="text-ink">{value}</span>
    </div>
  );
}

export default function ConfirmedPage() {
  return (
    <Suspense fallback={<Shell><div className="py-16 text-center text-[13px] text-muted">Loading…</div></Shell>}>
      <ConfirmationInner />
    </Suspense>
  );
}