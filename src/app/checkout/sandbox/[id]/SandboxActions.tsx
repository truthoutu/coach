"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * Pay / Decline controls for the sandbox hosted page.
 *
 * Posts the decision to `/api/checkout/sandbox`, then routes through the same
 * confirmation URL a real provider redirect would use, so verification always
 * runs through `/api/checkout/verify`.
 */
export default function SandboxActions({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"paid" | "declined" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (outcome: "paid" | "declined") => {
    setBusy(outcome);
    setError(null);
    try {
      const res = await fetch("/api/checkout/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, outcome }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "We couldn't record that decision.");
      }
      router.replace(`/checkout/confirmed?provider=sandbox&session_id=${sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't record that decision.");
      setBusy(null);
    }
  };

  return (
    <div className="mt-6 space-y-3">
      <button
        type="button"
        onClick={() => void decide("paid")}
        disabled={busy !== null}
        className="btn-primary w-full disabled:opacity-60"
      >
        {busy === "paid" ? (
          <>
            <Loader2 size={14} className="animate-spin" /> Processing…
          </>
        ) : (
          "Pay"
        )}
      </button>
      <button
        type="button"
        onClick={() => void decide("declined")}
        disabled={busy !== null}
        className="btn-outline w-full disabled:opacity-60"
      >
        {busy === "declined" ? "Declining…" : "Decline"}
      </button>
      {error && (
        <p role="alert" className="text-[12px] text-alert">
          {error}
        </p>
      )}
    </div>
  );
}
