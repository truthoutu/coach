"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { Bell, X } from "lucide-react";
import { hasFirebaseWebConfig } from "@/lib/firebase/config";
import {
  PushError,
  disablePush,
  enablePush,
  pushLooksSupported,
  rememberFid,
  resumePush,
  storedFid,
  watchForeground,
  watchRegistered,
  watchUnregistered,
  type ForegroundNotification,
} from "@/lib/firebase/client";

/**
 * Owns the browser's push state for the whole app.
 *
 * Nothing here prompts for permission on load: the provider only *reports*
 * state and exposes `enable`, which the opt-in control calls after a click.
 * The Firebase SDK is not downloaded at all until either the visitor opts in or
 * an installation from an earlier visit is being resumed.
 */

export type PushStatus =
  | "checking"
  | "unsupported"
  | "unconfigured"
  | "blocked"
  | "off"
  | "on";

export interface PushContextValue {
  status: PushStatus;
  /** Present once this browser is registered. */
  fid: string | null;
  busy: boolean;
  error: string;
  notice: string;
  topics: string[];
  /**
   * True when the visitor has never narrowed anything and receives every
   * ordinary announcement. Distinct from `topics: []`, which now means "none".
   */
  allTopics: boolean;
  /** False when the store has no Firebase config or the browser cannot push. */
  available: boolean;
  enable: (email?: string) => Promise<void>;
  disable: () => Promise<void>;
  sendTest: () => Promise<void>;
  saveTopics: (topics: string[]) => Promise<void>;
  /** Links an already-enabled browser to an order address. Never prompts. */
  linkEmail: (email?: string) => Promise<void>;
}

const PushContext = createContext<PushContextValue | null>(null);

interface Toast extends ForegroundNotification {
  id: string;
}

interface InstallationResponse {
  ok?: boolean;
  enabled?: boolean;
  topics?: string[];
  allTopics?: boolean;
  registered?: boolean;
  error?: string;
}

export default function PushProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<PushStatus>("checking");
  const [fid, setFid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [topics, setTopics] = useState<string[]>([]);
  const [allTopics, setAllTopics] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const timers = useRef<number[]>([]);

  const configured = useMemo(() => hasFirebaseWebConfig(), []);

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = useCallback(
    (payload: ForegroundNotification) => {
      const id = `${payload.tag}:${Date.now()}`;
      setToasts((current) => [...current.slice(-2), { ...payload, id }]);
      const timer = window.setTimeout(() => dismissToast(id), 8000);
      timers.current.push(timer);
    },
    [dismissToast],
  );

  useEffect(() => {
    return () => {
      for (const timer of timers.current) window.clearTimeout(timer);
      timers.current = [];
    };
  }, []);

  /** Uploads this browser's FID to the server (idempotent upsert). */
  const saveInstallation = useCallback(
    async (installationId: string, email?: string, nextTopics?: string[]) => {
      const response = await fetch("/api/push/installations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fid: installationId,
          email,
          locale: navigator.language,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          userAgent: navigator.userAgent,
          ...(nextTopics ? { topics: nextTopics } : {}),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as InstallationResponse;
      if (!response.ok) throw new Error(data.error || "Could not save this browser.");
      rememberFid(installationId);
      setFid(installationId);
      if (data.topics) setTopics(data.topics);
      if (typeof data.allTopics === "boolean") setAllTopics(data.allTopics);
      return data;
    },
    [],
  );

  // On mount: report the state, and resume an installation from a past visit.
  //
  // Deferred by one macrotask on purpose. Reading `Notification.permission` and
  // localStorage and calling setState during the effect body would add a second
  // render pass before the first paint (and trips
  // `react-hooks/set-state-in-effect`); after it, the first paint is already the
  // final one and nothing the visitor sees changes.
  useEffect(() => {
    let cancelled = false;

    const boot = () => {
      if (cancelled) return;

      if (!configured) {
        setStatus("unconfigured");
        return;
      }
      if (!pushLooksSupported()) {
        setStatus("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        setStatus("blocked");
        return;
      }

      const cached = storedFid();
      if (!cached) {
        setStatus("off");
        return;
      }

      setFid(cached);
      setStatus(Notification.permission === "granted" ? "on" : "off");

      void (async () => {
        try {
          const response = await fetch(`/api/push/installations?fid=${encodeURIComponent(cached)}`, {
            cache: "no-store",
          });
          const data = (await response.json().catch(() => ({}))) as InstallationResponse;
          if (cancelled) return;
          if (data.registered && data.enabled) {
            setTopics(data.topics ?? []);
            if (typeof data.allTopics === "boolean") setAllTopics(data.allTopics);
          } else if (data.registered) {
            // The server retired this row (opted out, or FCM said it was gone).
            setStatus("off");
          }
        } catch {
          /* offline: keep the optimistic state */
        }
        if (cancelled) return;
        await resumePush().catch(() => undefined);
      })();
    };

    const timer = window.setTimeout(boot, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [configured]);

  // Keep the server in step with FCM: a new FID is uploaded, a dropped one is
  // disabled. Both are subscriptions because FCM can reissue or revoke an
  // installation long after the click that enabled it.
  const lastUploaded = useRef<string | null>(null);
  /** The `${fid}:${address}` pair already sent, so a tracker mount cannot loop. */
  const linkedEmail = useRef<string | null>(null);

  useEffect(() => {
    if (status !== "on") return;
    const stopRegistered = watchRegistered((installationId) => {
      if (lastUploaded.current === installationId) return;
      lastUploaded.current = installationId;
      void saveInstallation(installationId).catch(() => undefined);
    });
    const stopUnregistered = watchUnregistered((installationId) => {
      void fetch("/api/push/installations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fid: installationId }),
      }).catch(() => undefined);
      setFid(null);
      setStatus("off");
    });
    const stopForeground = watchForeground(pushToast);

    return () => {
      stopRegistered();
      stopUnregistered();
      stopForeground();
    };
  }, [status, pushToast, saveInstallation]);

  const enable = useCallback(
    async (email?: string) => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        const installationId = await enablePush();
        lastUploaded.current = installationId;
        await saveInstallation(installationId, email, topics.length > 0 ? topics : undefined);
        setStatus("on");
        setNotice(
          email
            ? "Order updates for this address will now arrive in this browser."
            : "Notifications are on for this browser.",
        );
      } catch (err) {
        const message =
          err instanceof PushError
            ? err.message
            : "Could not enable notifications on this browser. Please try again.";
        setError(message);
        if (err instanceof PushError) {
          if (err.code === "blocked") setStatus("blocked");
          if (err.code === "unsupported") setStatus("unsupported");
          if (err.code === "unconfigured") setStatus("unconfigured");
        }
      } finally {
        setBusy(false);
      }
    },
    [saveInstallation, topics],
  );

  const disable = useCallback(async () => {
    setBusy(true);
    setError("");
    setNotice("");
    const installationId = fid ?? storedFid();
    try {
      // Best effort at FCM first; the server row is disabled either way, so a
      // browser whose SDK call fails still stops receiving notifications.
      await disablePush().catch(() => undefined);
      if (installationId) {
        await fetch("/api/push/installations", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fid: installationId }),
        }).catch(() => undefined);
      }
      setFid(null);
      setStatus("off");
      setNotice("Notifications are off for this browser.");
    } finally {
      setBusy(false);
    }
  }, [fid]);

  const sendTest = useCallback(async () => {
    const installationId = fid ?? storedFid();
    if (!installationId) {
      setError("Enable notifications first, then send the test.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fid: installationId }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        result?: { accepted: number; failed: number; skipped?: string };
      };
      if (!response.ok) throw new Error(data.error || "The test could not be sent.");
      if (data.result?.accepted) {
        setNotice(
          "Test handed to FCM. It is only proof of delivery if the notification actually appears.",
        );
      } else {
        setError(
          data.result?.skipped === "firebase-not-configured"
            ? "The server has no Firebase credentials, so nothing was sent."
            : "FCM did not accept the test message.",
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The test could not be sent.");
    } finally {
      setBusy(false);
    }
  }, [fid]);

  const saveTopics = useCallback(
    async (next: string[]) => {
      const installationId = fid ?? storedFid();
      if (!installationId) return;
      setBusy(true);
      setError("");
      try {
        // Always an explicit array — including `[]`. That is the whole point:
        // an empty list now means "I chose nothing", not "I never chose".
        await saveInstallation(installationId, undefined, next);
        setTopics(next);
        // Choosing anything — even nothing — ends the "no preference" state.
        setAllTopics(false);
        setNotice("Notification preferences saved.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save preferences.");
      } finally {
        setBusy(false);
      }
    },
    [fid, saveInstallation],
  );

  /**
   * Attaches this browser to an order address after the fact.
   *
   * The footer opt-in has no address to give, so its row carries `email: null`,
   * and an order-status push (which goes to `notifyEmail`) can never match it.
   * Opening the tracker for a real order supplies the address, so an
   * already-enabled browser is linked the first time it sees one. Silent on
   * purpose: nothing was clicked here, so nothing is announced.
   */
  const linkEmail = useCallback(
    async (email?: string) => {
      const address = (email ?? "").trim().toLowerCase();
      if (!address.includes("@")) return;
      const installationId = fid ?? storedFid();
      if (!installationId || status !== "on") return;
      const key = `${installationId}:${address}`;
      if (linkedEmail.current === key) return;
      linkedEmail.current = key;
      try {
        await saveInstallation(installationId, address);
      } catch {
        // Leave the ref unset so a later mount (or a resumed session) retries.
        linkedEmail.current = null;
      }
    },
    [fid, status, saveInstallation],
  );

  const value = useMemo<PushContextValue>(
    () => ({
      status,
      fid,
      busy,
      error,
      notice,
      topics,
      allTopics,
      available: configured && (status === "on" || status === "off" || status === "blocked"),
      enable,
      disable,
      sendTest,
      saveTopics,
      linkEmail,
    }),
    [status, fid, busy, error, notice, topics, allTopics, configured, enable, disable, sendTest, saveTopics, linkEmail],
  );

  return (
    <PushContext.Provider value={value}>
      {children}
      {/* Foreground messages. The service worker stays quiet while a tab is
          focused, so anything arriving here is shown in-app instead. */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 left-4 z-[60] flex w-[min(21rem,calc(100vw-2rem))] flex-col gap-2"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto border border-hairline bg-paper p-4 shadow-[0_10px_30px_rgba(0,0,0,0.12)]"
          >
            <div className="flex items-start gap-3">
              <Bell size={15} className="mt-0.5 shrink-0 text-ink" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink">
                  {toast.title}
                </p>
                <p className="mt-1 text-[13px] leading-snug text-ink-soft">{toast.body}</p>
                <Link
                  href={toast.url}
                  onClick={() => dismissToast(toast.id)}
                  className="mt-2 inline-block text-[11px] font-semibold uppercase tracking-[0.14em] underline"
                >
                  Open
                </Link>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-muted transition-colors hover:text-ink"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </PushContext.Provider>
  );
}

/** Null outside the provider, so a component can render optimistically. */
export function usePush(): PushContextValue | null {
  return useContext(PushContext);
}

