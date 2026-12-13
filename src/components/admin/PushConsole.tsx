"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Loader2,
  MonitorSmartphone,
  RefreshCw,
  Send,
  Users,
} from "lucide-react";

/**
 * Push console for `/admin`.
 *
 * Everything shown here is read back from the server: the installation count is
 * `COUNT(*)`, and "accepted" is what FCM acknowledged — not a claim that anyone
 * saw the notification. When nothing could be sent the reason is shown
 * (`skipped`), because a silent zero is worse than an error.
 */

interface PushSummary {
  reachable: number;
  disabled: number;
  addresses: number;
  topics: Record<string, number>;
}

interface InstallationRow {
  id: string;
  fid: string;
  email: string | null;
  platform: string | null;
  locale: string | null;
  topics: string[];
  allTopics: boolean;
  enabled: boolean;
  lastError: string | null;
  failureCount: number;
  lastSeenAt: string;
  createdAt: string;
}

interface SendRow {
  id: string;
  kind: string;
  title: string;
  body: string;
  url: string | null;
  audience: string;
  requested: number;
  accepted: number;
  failed: number;
  details: { failures?: { fid: string; code: string; message: string }[] } | null;
  createdAt: string;
}

interface PushState {
  configured: boolean;
  /** Why the server can or cannot send — mirrors `PushConfigStatus`. */
  config?: {
    configured: boolean;
    source: string;
    problem: string | null;
  };
  /** Whether the browser half is configured — the opt-in hides when it is not. */
  web?: { configured: boolean; missing: string[] };
  database: boolean;
  summary: PushSummary | null;
  recent: SendRow[];
  installations: InstallationRow[];
}

interface SendResult {
  requested: number;
  accepted: number;
  failed: number;
  failures: { fid: string; code: string; message: string; permanent: boolean }[];
  skipped?: string;
}

/**
 * What each server-side configuration problem means in the console's words.
 * These come from `pushConfiguration()` so a broken deployment names the
 * variable at fault instead of leaving the operator to guess.
 */
const CONFIG_PROBLEMS: Record<string, string> = {
  "missing-service-account":
    "No Firebase service account is set. Add FIREBASE_SERVICE_ACCOUNT_JSON (the whole JSON on one line) to the server environment, then redeploy.",
  "invalid-service-account-json":
    "FIREBASE_SERVICE_ACCOUNT_JSON is set but is not valid JSON — usually a truncated paste or an unwrapped line break. Re-paste it as a single JSON object.",
  "incomplete-service-account":
    "FIREBASE_SERVICE_ACCOUNT_JSON parsed but is missing project_id, client_email or private_key. Use the file from Project settings → Service accounts → Generate new private key.",
};

const SKIP_REASONS: Record<string, string> = {
  "firebase-not-configured": "The server has no Firebase Admin credentials, so nothing was sent.",
  "firebase-init-failed": "The Firebase Admin SDK could not start. Check the service-account values.",
  "no-recipients": "No enabled installation matched that audience.",
  "no-database": "The database is not configured, so the audience could not be read.",
  "invalid-email": "That does not look like an email address.",
};

type Audience = "all" | "email" | "fids" | "one";

export default function PushConsole() {
  const [state, setState] = useState<PushState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");
  const [audience, setAudience] = useState<Audience>("all");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const [sendError, setSendError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/push", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load push state.");
      setState(data as PushState);
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load push state.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Deferred one macrotask: `load` ends in setState, and calling it directly in
  // the effect body adds a render pass before the first paint.
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const reset = () => {
    setConfirming(false);
    setResult(null);
    setSendError("");
  };

  /** Posts to the admin route, which re-checks the Basic credential itself. */
  const submit = async () => {
    setSending(true);
    setSendError("");
    setResult(null);
    try {
      const response = await fetch("/api/admin/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body,
          url,
          audience,
          email,
          topic: topic || undefined,
          ids: selected,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "The send failed.");
      setResult(data.result as SendResult);
      setConfirming(false);
      void load();
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "The send failed.");
    } finally {
      setSending(false);
    }
  };

  const summary = state?.summary ?? null;

  const recipientLabel =
    audience === "all"
      ? topic
        ? `every install that opted into “${topic}” (plus ones that opted into everything)`
        : `all ${summary?.reachable ?? 0} enabled installation${summary?.reachable === 1 ? "" : "s"}`
      : audience === "email"
        ? `every enabled installation linked to ${email || "that address"}`
        : audience === "fids"
          ? `${selected.length} selected installation${selected.length === 1 ? "" : "s"}`
          : "1 installation";

  const canSend = title.trim().length > 0 && body.trim().length > 0;

  return (
    <div className="space-y-8">
      {!state?.configured && state !== null ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-bold uppercase tracking-wider">Server credentials missing</p>
            <p className="mt-1 leading-relaxed">
              {CONFIG_PROBLEMS[state.config?.problem ?? ""] ?? (
                <>
                  Browsers can register, but nothing can be sent until{" "}
                  <code className="font-mono">FIREBASE_SERVICE_ACCOUNT_JSON</code> (or the
                  project/client-email/private-key trio) is set on the server.
                </>
              )}
            </p>
          </div>
        </div>
      ) : null}

      {state?.web && !state.web.configured ? (
        <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-bold uppercase tracking-wider">Browser config incomplete</p>
            <p className="mt-1 leading-relaxed">
              The storefront hides <em>Enable notifications</em> until these are set:{" "}
              <code className="font-mono">{state.web.missing.join(", ")}</code>. They are
              <code className="mx-1 font-mono">NEXT_PUBLIC_*</code> values, which are baked in at
              build time — set them in the project&apos;s environment and redeploy.
            </p>
          </div>
        </div>
      ) : null}

      {loadError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
          {loadError}
        </div>
      ) : null}

      {/* Stats */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Reachable installs", value: summary?.reachable ?? 0, icon: <MonitorSmartphone size={18} /> },
          { label: "Turned off / retired", value: summary?.disabled ?? 0, icon: <Bell size={18} /> },
          { label: "Addresses linked", value: summary?.addresses ?? 0, icon: <Users size={18} /> },
          {
            label: "Topics in use",
            value: Object.keys(summary?.topics ?? {}).length,
            icon: <CheckCircle2 size={18} />,
          },
        ].map((card) => (
          <div key={card.label} className="space-y-2 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-[10px] font-semibold uppercase tracking-wider">{card.label}</span>
              <span className="text-gray-400">{card.icon}</span>
            </div>
            <p className="font-mono text-2xl font-bold text-gray-900">
              {loading ? "—" : card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Composer */}
      <div className="space-y-5 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl font-bold">Send a notification</h2>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void load();
            }}
            className="flex items-center gap-1.5 text-xs font-mono font-semibold text-gray-600 hover:text-black"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-gray-700">
              Title *
            </label>
            <input
              type="text"
              value={title}
              maxLength={120}
              onChange={(event) => {
                setTitle(event.target.value);
                reset();
              }}
              placeholder="New arrivals are live"
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm outline-none focus:ring-1 focus:ring-black"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-gray-700">
              Destination path (optional)
            </label>
            <input
              type="text"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                reset();
              }}
              placeholder="/category/new-arrivals"
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 font-mono text-sm outline-none focus:ring-1 focus:ring-black"
            />
            <p className="mt-1 text-[11px] text-gray-500">
              Must start with “/”. Anything else is ignored, so a notification cannot bounce a
              customer off the site.
            </p>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-gray-700">
            Message *
          </label>
          <textarea
            rows={3}
            value={body}
            maxLength={500}
            onChange={(event) => {
              setBody(event.target.value);
              reset();
            }}
            placeholder="The new season just landed — take a look before it sells out."
            className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm outline-none focus:ring-1 focus:ring-black"
          />
          <p className="mt-1 text-right font-mono text-[11px] text-gray-400">{body.length}/500</p>
        </div>

        {/* Audience */}
        <div className="space-y-3">
          <span className="block text-xs font-bold uppercase tracking-wider text-gray-700">
            Recipients
          </span>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                { id: "all", label: "All subscribed installations" },
                { id: "email", label: "One email address" },
                { id: "fids", label: "Selected installations" },
                { id: "one", label: "Test one installation" },
              ] as { id: Audience; label: string }[]
            ).map((option) => (
              <label
                key={option.id}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                  audience === option.id
                    ? "border-black bg-gray-50 font-semibold text-black"
                    : "border-gray-300 text-gray-700"
                }`}
              >
                <input
                  type="radio"
                  name="push-audience"
                  checked={audience === option.id}
                  onChange={() => {
                    setAudience(option.id);
                    reset();
                  }}
                  className="accent-black"
                />
                {option.label}
              </label>
            ))}
          </div>

          {audience === "all" ? (
            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-gray-700">
                Topic filter (optional)
              </label>
              <select
                value={topic}
                onChange={(event) => {
                  setTopic(event.target.value);
                  reset();
                }}
                className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm outline-none focus:ring-1 focus:ring-black"
              >
                <option value="">Everyone</option>
                <option value="orders">Order updates</option>
                <option value="drops">New arrivals</option>
                <option value="editorial">Journal &amp; editorial</option>
              </select>
            </div>
          ) : null}

          {audience === "email" ? (
            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-gray-700">
                Customer email
              </label>
              <input
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  reset();
                }}
                placeholder="customer@example.com"
                className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm outline-none focus:ring-1 focus:ring-black"
              />
            </div>
          ) : null}

          {audience === "fids" || audience === "one" ? (
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2">
              {(state?.installations ?? []).filter((row) => row.enabled).length === 0 ? (
                <p className="p-2 text-xs text-gray-500">
                  No enabled installations yet. Open the storefront, click “Enable notifications”, and
                  it will appear here.
                </p>
              ) : (
                (state?.installations ?? [])
                  .filter((row) => row.enabled)
                  .map((row) => {
                    const checked = selected.includes(row.id);
                    return (
                      <label
                        key={row.id}
                        className="flex cursor-pointer items-center justify-between gap-3 rounded px-2 py-1.5 text-xs hover:bg-gray-50"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type={audience === "one" ? "radio" : "checkbox"}
                            name={audience === "one" ? "push-one" : undefined}
                            checked={checked}
                            onChange={() => {
                              setSelected(
                                audience === "one"
                                  ? [row.id]
                                  : checked
                                    ? selected.filter((id) => id !== row.id)
                                    : [...selected, row.id],
                              );
                              reset();
                            }}
                            className="accent-black"
                          />
                          <span className="font-mono">{row.fid}</span>
                          <span className="text-gray-500">{row.platform ?? "unknown"}</span>
                        </span>
                        <span className="truncate text-gray-500">{row.email ?? "anonymous"}</span>
                      </label>
                    );
                  })
              )}
            </div>
          ) : null}
        </div>

        <p className="text-xs text-gray-600">
          This will notify <strong>{recipientLabel}</strong>.
        </p>

        {!confirming ? (
          <button
            type="button"
            disabled={!canSend || sending}
            onClick={() => {
              setResult(null);
              setSendError("");
              setConfirming(true);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-black py-4 text-xs font-bold uppercase tracking-widest text-white shadow-md transition-colors hover:bg-gray-800 disabled:opacity-40"
          >
            <Send size={15} /> Review &amp; send
          </button>
        ) : (
          <div className="space-y-3 rounded-xl border border-black bg-gray-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-900">
              Confirm broadcast
            </p>
            <p className="text-xs leading-relaxed text-gray-700">
              “{title}” will be sent to {recipientLabel}. This cannot be undone.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void submit()}
                disabled={sending}
                className="flex items-center gap-2 rounded-lg bg-black px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50"
              >
                {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {sending ? "Sending…" : "Send now"}
              </button>
              <button
                type="button"
                onClick={reset}
                disabled={sending}
                className="rounded-lg border border-gray-300 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-gray-700 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {sendError ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
            {sendError}
          </p>
        ) : null}

        {result ? (
          <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-4 text-xs">
            <p className="font-bold uppercase tracking-wider text-gray-700">FCM response</p>
            {result.skipped ? (
              <p className="text-amber-800">
                Nothing was sent — {SKIP_REASONS[result.skipped] ?? result.skipped}
              </p>
            ) : (
              <p className="text-gray-700">
                Handed to FCM for <strong>{result.accepted}</strong> of {result.requested}{" "}
                installation{result.requested === 1 ? "" : "s"}
                {result.failed > 0 ? `, ${result.failed} failed` : ""}. Accepted is not the same as
                seen — check the device.
              </p>
            )}
            {result.failures.length > 0 ? (
              <ul className="space-y-1 font-mono text-[11px] text-rose-800">
                {result.failures.slice(0, 5).map((failure) => (
                  <li key={failure.fid}>
                    {failure.fid.slice(0, 10)}… · {failure.code}
                    {failure.permanent ? " (installation retired)" : ""}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Recent sends */}
      <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h2 className="font-serif text-xl font-bold">Recent sends</h2>
        {(state?.recent ?? []).length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-500">
            Nothing sent yet. The first broadcast will be logged here with FCM&apos;s own answer.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-gray-200 bg-gray-50 font-semibold uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-4 py-3">When</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Audience</th>
                  <th className="px-4 py-3">Accepted</th>
                  <th className="px-4 py-3">Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {(state?.recent ?? []).map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-mono text-gray-500">
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold">{row.title}</span>
                      <span className="block text-gray-500">{row.body.slice(0, 80)}</span>
                    </td>
                    <td className="px-4 py-3 font-mono text-gray-600">{row.audience}</td>
                    <td className="px-4 py-3 font-mono font-bold text-emerald-700">
                      {row.accepted}/{row.requested}
                    </td>
                    <td className="px-4 py-3 font-mono text-rose-700">{row.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Installations */}
      <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h2 className="font-serif text-xl font-bold">Registered installations</h2>
        <p className="text-xs text-gray-600">
          One row per browser that opted in. The installation id is truncated on purpose: it is the
          value FCM addresses, so it is treated as a secret.
        </p>
        {(state?.installations ?? []).length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-500">No browsers registered yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-gray-200 bg-gray-50 font-semibold uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-4 py-3">Installation</th>
                  <th className="px-4 py-3">Device</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Topics</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {(state?.installations ?? []).map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-mono">{row.fid}</td>
                    <td className="px-4 py-3 text-gray-600">{row.platform ?? "unknown"}</td>
                    <td className="px-4 py-3 text-gray-600">{row.email ?? "—"}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {row.topics.length > 0
                        ? row.topics.join(", ")
                        : row.allTopics
                          ? "all announcements"
                          : "none"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                          row.enabled ? "bg-emerald-100 text-emerald-800" : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {row.enabled ? "enabled" : "off"}
                      </span>
                      {row.lastError ? (
                        <span className="mt-1 block font-mono text-[10px] text-rose-700">
                          {row.lastError}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-mono text-gray-500">
                      {new Date(row.lastSeenAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
