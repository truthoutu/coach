"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Lock } from "lucide-react";

/**
 * The dashboard's real sign-in screen.
 *
 * It replaces the browser's raw Basic-auth dialog. The old dialog asked for an
 * "email" while the server only accepted the literal username `admin`, which
 * made a configured deployment look broken. This page says exactly what is
 * expected and keeps the password off the URL.
 */
export default function AdminLoginPage() {
  const [identity, setIdentity] = useState("admin");
  const [passwordConfigured, setPasswordConfigured] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/login", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { identity?: string; passwordConfigured?: boolean }) => {
        if (cancelled) return;
        if (data.identity) {
          setIdentity(data.identity);
          setEmail(data.identity);
        }
        if (typeof data.passwordConfigured === "boolean") setPasswordConfigured(data.passwordConfigured);
      })
      .catch(() => { /* the form still works with the default id */ });
    return () => { cancelled = true; };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? "We couldn't sign you in. Please try again.");
        setSubmitting(false);
        return;
      }
      window.location.assign("/admin");
    } catch {
      setError("We couldn't reach the server. Please try again.");
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f5f5] px-4 font-sans text-black">
      <div className="w-full max-w-md border border-neutral-300 bg-white p-8 shadow-sm sm:p-10">
        <p className="text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-neutral-500">COACH</p>
        <h1 className="headline-serif mt-4 text-center text-3xl">Admin sign in</h1>
        <p className="mt-3 text-center text-[13px] leading-relaxed text-neutral-600">
          Use your store admin email and password to open the dashboard.
        </p>

        {!passwordConfigured && (
          <p className="mt-5 border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-900" role="alert">
            Sign-in is not configured. Set <code>STORE_ADMIN_PASSWORD</code> in the hosting environment and redeploy.
          </p>
        )}

        <form onSubmit={submit} className="mt-8 space-y-5">
          <label className="block text-[12px] font-semibold uppercase tracking-wider text-neutral-700">
            Admin email
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={identity}
              className="mt-2 w-full border border-neutral-400 px-3 py-3 text-[14px] font-normal normal-case tracking-normal outline-none transition-colors focus:border-black"
            />
          </label>
          <label className="block text-[12px] font-semibold uppercase tracking-wider text-neutral-700">
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-2 w-full border border-neutral-400 px-3 py-3 text-[14px] font-normal normal-case tracking-normal outline-none transition-colors focus:border-black"
            />
          </label>

          {error && <p className="text-[13px] text-red-700" role="alert">{error}</p>}

          <button
            type="submit"
            disabled={submitting || !passwordConfigured}
            className="flex min-h-11 w-full items-center justify-center gap-2 bg-black px-5 text-[13px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? <><Loader2 size={16} className="animate-spin" /> Signing in…</> : <><Lock size={15} /> Sign in</>}
          </button>
        </form>

        <p className="mt-6 text-center text-[12px] leading-relaxed text-neutral-500">
          No admin email configured on this deployment? Use <code className="font-semibold text-neutral-800">{identity}</code> as the sign-in ID.
        </p>
        <Link href="/" className="mt-6 flex items-center justify-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-neutral-600 hover:text-black">
          <ArrowLeft size={14} /> Back to storefront
        </Link>
      </div>
    </main>
  );
}
