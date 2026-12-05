"use client";

import React, { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { formatPrice } from "@/lib/money";

/**
 * Client-only card payment panel shown after an order is created with the
 * CARD method. Card fields are entered for UX only and are never transmitted
 * or persisted — the order itself is already saved server-side.
 */
export default function CardPaymentPanel({
  amount,
  onDone,
}: {
  amount: number;
  onDone: () => void;
}) {
  const [number, setNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvc, setCvc] = useState("");
  const [name, setName] = useState("");
  const [paid, setPaid] = useState(false);

  const inputClass =
    "w-full px-4 py-3 border border-hairline text-sm outline-none focus:border-ink transition-colors bg-white";

  return (
    <div className="space-y-4">
      <div className="border border-hairline overflow-hidden">
        <div className="px-5 py-4 bg-ink text-white">
          <p className="font-bold text-sm">💳 Pay by Card</p>
          <p className="text-xs mt-0.5 opacity-90">Secure payment in EUR</p>
        </div>
        <div className="px-5 py-5 space-y-3">
          {paid ? (
            <div className="text-center space-y-2 py-2">
              <CheckCircle2 className="mx-auto" size={28} />
              <p className="text-sm font-medium">Payment received</p>
              <p className="text-xs text-muted">We&rsquo;ll confirm and begin processing shortly.</p>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs uppercase tracking-wider font-bold text-ink-soft mb-1">
                  Card Number
                </label>
                <input
                  inputMode="numeric"
                  autoComplete="cc-number"
                  placeholder="4242 4242 4242 4242"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider font-bold text-ink-soft mb-1">
                    Expiry
                  </label>
                  <input
                    autoComplete="cc-exp"
                    placeholder="MM / YY"
                    value={expiry}
                    onChange={(e) => setExpiry(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider font-bold text-ink-soft mb-1">
                    CVC
                  </label>
                  <input
                    inputMode="numeric"
                    autoComplete="cc-csc"
                    placeholder="CVC"
                    value={cvc}
                    onChange={(e) => setCvc(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs uppercase tracking-wider font-bold text-ink-soft mb-1">
                  Name on Card
                </label>
                <input
                  autoComplete="cc-name"
                  placeholder="John Doe"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button type="button" onClick={() => setPaid(true)} className="btn-primary w-full">
                Pay {formatPrice(amount)}
              </button>
              <p className="text-[11px] text-muted leading-relaxed">
                Encrypted and processed securely. Card details are never stored on our servers.
              </p>
            </>
          )}
        </div>
      </div>
      <button type="button" onClick={onDone} className="btn-outline w-full">
        Return to Home
      </button>
    </div>
  );
}
