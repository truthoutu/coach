"use client";

import { useState } from "react";
import { Check, CheckCircle2, Copy, Eye, Loader2, LockKeyhole, MapPin, Send, ShieldCheck } from "lucide-react";
import { normaliseMethodId, paymentMethodLabel } from "@/lib/payments/methods";
import type { Address } from "@/lib/checkout/types";

export interface AdminOrderDetail {
  number: string;
  customerName: string;
  email: string;
  phone: string | null;
  billing: Address;
  delivery: Address;
  total: number;
  currency: string;
  status: string;
  paymentMethod: string;
  paymentNote: string | null;
  customerPaidAt: string | null;
  createdAt: string;
  items: { id: string; name: string; quantity: number; priceLabel: string; image: string }[];
  card: { brand: string; last4: string; holder: string; expiry: string; canReveal: boolean } | null;
}

function addressLines(address: Address): string[] {
  return [
    `${address.firstName} ${address.lastName}`.trim(),
    address.address,
    address.address2 ?? "",
    `${address.city} ${address.postalCode}`.trim(),
    address.country,
  ].filter(Boolean);
}

async function copyText(value: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const area = document.createElement("textarea");
  area.value = value;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  document.execCommand("copy");
  document.body.removeChild(area);
}

export default function OrderDetail({ order, onSaved }: { order: AdminOrderDetail; onSaved: () => void }) {
  const [note, setNote] = useState(order.paymentNote ?? "");
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<{ number: string; cvc: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const [sent, setSent] = useState(Boolean(order.paymentNote));

  const methodId = normaliseMethodId(order.paymentMethod);
  const isManual = methodId !== null && methodId !== "card";

  const template = (label: string, value: string) =>
    `${label}: send exactly ${order.total.toFixed(2)} ${order.currency} to\n${value}\n\nInclude order ${order.number} as the reference. After sending, tap “I have paid” on your order page.`;

  const templates: Record<string, string> = {
    bitcoin: template("Current Bitcoin wallet address", "[paste fresh BTC address]"),
    zelle: template("Fresh Zelle recipient", "[paste fresh phone/email]"),
    chime: template("Current Chime recipient", "[paste fresh $ChimeSign/phone/email]"),
    cashapp: template("Current Cash App $cashtag", "[paste fresh $cashtag]"),
    gift_card: `Gift card received. Our team is checking the code now. Order ${order.number}.`,
  };

  const applyTemplate = () => {
    if (methodId && templates[methodId]) setNote(templates[methodId]);
  };

  const saveNote = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(order.number)}/payment-note`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentNote: note }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not send the payment details.");
      setSent(true);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the payment note.");
    } finally {
      setBusy(false);
    }
  };

  const revealCard = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(order.number)}/card`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not reveal the card.");
      setRevealed({ number: data.card.number, cvc: data.card.cvc });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reveal the card.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="border-t border-gray-200 bg-gray-50 p-5 text-left text-xs space-y-5">
      <div className="grid gap-5 md:grid-cols-3">
        <div>
          <h4 className="mb-2 font-bold uppercase tracking-wider text-gray-500">Contact</h4>
          <p className="font-semibold">{order.customerName}</p>
          <p className="break-all">{order.email}</p>
          {order.phone && <p>{order.phone}</p>}
          <p className="mt-1 text-gray-500">Placed {new Date(order.createdAt).toLocaleString()}</p>
        </div>
        <div>
          <h4 className="mb-2 flex items-center gap-1.5 font-bold uppercase tracking-wider text-gray-500"><MapPin size={12} aria-hidden /> Billing</h4>
          {addressLines(order.billing).map((line, i) => <p key={i}>{line}</p>)}
        </div>
        <div>
          <h4 className="mb-2 flex items-center gap-1.5 font-bold uppercase tracking-wider text-gray-500"><MapPin size={12} aria-hidden /> Delivery</h4>
          {addressLines(order.delivery).map((line, i) => <p key={i}>{line}</p>)}
        </div>
      </div>

      <div>
        <h4 className="mb-2 font-bold uppercase tracking-wider text-gray-500">Items</h4>
        <ul className="space-y-1">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3">
              <span>{item.quantity} × {item.name}</span>
              <span className="font-mono">{item.priceLabel}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="border border-gray-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3">
          <h4 className="font-bold uppercase tracking-wider text-gray-500">Payment · {paymentMethodLabel(order.paymentMethod)}</h4>
          <strong className="font-mono text-sm">{order.total.toFixed(2)} {order.currency}</strong>
        </div>

        {order.card && (
          <div className="border border-gray-200 bg-gray-50 p-3 font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold tracking-wide">{order.card.brand} ···· {order.card.last4}</p>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-gray-500"><LockKeyhole size={11} aria-hidden /> Encrypted vault</span>
            </div>
            <p className="mt-1 text-gray-600">{order.card.holder} · Expires {order.card.expiry}</p>
            {order.card.canReveal && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void revealCard()} disabled={busy} className="inline-flex items-center gap-1 border border-gray-900 px-2 py-1 font-bold uppercase disabled:opacity-50">
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />}
                  Reveal full card
                </button>
                {revealed && (
                  <>
                    <code className="select-all bg-amber-50 px-2 py-1 font-bold text-gray-900">{revealed.number} · {revealed.cvc}</code>
                    <button type="button" onClick={() => void copyText(`${revealed.number}|${revealed.cvc}`).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })} className="inline-flex items-center gap-1 border border-gray-300 px-2 py-1 uppercase">
                      {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {isManual && (
          <div className="space-y-2 border border-gray-300 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3">
              <label className="font-bold" htmlFor={`note-${order.number}`}>
                <span className="inline-flex items-center gap-1.5"><ShieldCheck size={13} aria-hidden /> Send payment details to buyer</span>
              </label>
              <span className="text-[10px] uppercase tracking-wider text-gray-500">Rotating destination · live order page</span>
            </div>

            {sent && (
              <div className="flex items-start gap-2 border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                <p className="text-[11px] leading-relaxed">
                  Payment details are live. The customer sees them on the order page and received a notification.
                </p>
              </div>
            )}

            <textarea id={`note-${order.number}`} rows={7} maxLength={2000} value={note} onChange={(event) => { setNote(event.target.value); setSent(false); }} placeholder="Type the fresh payment details the customer should use..." className="w-full border border-gray-300 p-2 font-mono text-xs outline-none focus:border-black" />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={applyTemplate} className="inline-flex items-center gap-1 border border-gray-300 px-3 py-2 text-[10px] font-bold uppercase text-gray-700 hover:border-black">
                Use {methodId ? paymentMethodLabel(methodId) : "payment"} template
              </button>
              <p className="text-[11px] text-gray-600">Replace the bracketed placeholder with today’s receiving account.</p>
            </div>
            <button type="button" onClick={() => void saveNote()} disabled={busy || !note.trim()} className="inline-flex items-center gap-1 bg-black px-3 py-2 font-bold uppercase text-white disabled:opacity-50">
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} {sent ? "Update details" : "Send details to customer"}
            </button>
          </div>
        )}

        {!order.card && !isManual && <p className="text-gray-600">{order.paymentNote || "No payment instructions."}</p>}
        {error && <p role="alert" className="text-rose-700">{error}</p>}
      </div>
    </section>
  );
}
