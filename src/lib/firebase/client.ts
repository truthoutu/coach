"use client";

import { firebaseWebConfig, hasFirebaseWebConfig, vapidKey, SERVICE_WORKER_PATH } from "./config";
import type { Messaging } from "firebase/messaging";

/**
 * Browser side of FCM, using the FID-based registration API:
 * `register()` establishes the installation with FCM and `onRegistered()`
 * delivers the Firebase Installation ID — there is no token to collect, and
 * `getToken()` (the legacy call) is not used anywhere.
 *
 * Every `firebase/*` import below is dynamic on purpose: a visitor who never
 * opts in should not download the SDK at all, so nothing here runs until the
 * user clicks Enable (or already has, which is what the cached FID means).
 */

const FID_STORAGE_KEY = "coach.push.fid";

export type PushFailureCode =
  | "unconfigured"
  | "unsupported"
  | "blocked"
  | "no-fid"
  | "network"
  | "unknown";

export class PushError extends Error {
  readonly code: PushFailureCode;

  constructor(code: PushFailureCode, message: string) {
    super(message);
    this.name = "PushError";
    this.code = code;
  }
}

export function storedFid(): string | null {
  try {
    return window.localStorage.getItem(FID_STORAGE_KEY);
  } catch {
    // Private mode / storage disabled: push still works for this page view, the
    // id just cannot be remembered across reloads.
    return null;
  }
}

export function rememberFid(fid: string): void {
  try {
    window.localStorage.setItem(FID_STORAGE_KEY, fid);
  } catch {
    /* ignore */
  }
}

export function forgetFid(): void {
  try {
    window.localStorage.removeItem(FID_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** Cheap capability probe — no SDK download. Used to decide whether to offer the button. */
export function pushLooksSupported(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
  );
}

/** Authoritative check (`isSupported()` from the SDK). Loads the SDK, so it is only
 * called once a user has actually asked for notifications. */
export async function pushIsSupported(): Promise<boolean> {
  if (!pushLooksSupported()) return false;
  try {
    const { isSupported } = await import("firebase/messaging");
    return await isSupported();
  } catch {
    return false;
  }
}

async function firebaseApp() {
  const { getApps, initializeApp } = await import("firebase/app");
  const apps = getApps();
  return apps.length > 0 ? apps[0] : initializeApp(firebaseWebConfig());
}

async function messagingInstance() {
  const { getMessaging } = await import("firebase/messaging");
  return getMessaging(await firebaseApp());
}

/**
 * Registers the FCM service worker.
 *
 * The Firebase web config travels as query parameters because a static file in
 * `public/` cannot read `process.env` at runtime. These values are public by
 * definition (they ship in the bundle anyway), so the URL is not a leak — but
 * the *service account* never goes near it.
 */
async function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  const config = firebaseWebConfig();
  const params = new URLSearchParams({
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    storageBucket: config.storageBucket,
    messagingSenderId: config.messagingSenderId,
    appId: config.appId,
  });
  if (config.measurementId) params.set("measurementId", config.measurementId);

  const existing = await navigator.serviceWorker.getRegistrations();
  const match = existing.find((registration) => {
    const active = registration.active ?? registration.waiting ?? registration.installing;
    return Boolean(active?.scriptURL.includes(SERVICE_WORKER_PATH));
  });
  if (match) return match;

  return navigator.serviceWorker.register(`${SERVICE_WORKER_PATH}?${params.toString()}`, {
    scope: "/",
  });
}

/**
 * The FID arrives through `onRegistered()`, not as the return value of
 * `register()` — so the listener is attached *before* registering, or a fast
 * callback would fire into nothing.
 */
function firstRegisteredFid(messaging: Messaging, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let unsubscribe: (() => void) | null = null;

    const finish = (error?: Error, fid?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        unsubscribe?.();
      } catch {
        /* ignore */
      }
      if (fid) resolve(fid);
      else reject(error ?? new PushError("no-fid", "FCM did not return an installation id."));
    };

    const timer = setTimeout(
      () => finish(new PushError("no-fid", "FCM did not return an installation id in time.")),
      timeoutMs,
    );

    void (async () => {
      const { onRegistered } = await import("firebase/messaging");
      if (settled) return;
      unsubscribe = onRegistered(messaging, (fid) => {
        if (fid) finish(undefined, fid);
      });
    })();
  });
}

/**
 * Full opt-in: permission → service worker → FCM registration → FID.
 *
 * Permission is requested here and nowhere else, which is the whole point of the
 * explicit button: a storefront that prompts on load trains visitors to hit
 * "Block", and a blocked origin cannot be re-prompted from the page.
 */
export async function enablePush(): Promise<string> {
  if (!hasFirebaseWebConfig()) {
    throw new PushError("unconfigured", "Notifications are not configured for this store yet.");
  }
  if (!(await pushIsSupported())) {
    throw new PushError("unsupported", "This browser does not support web push.");
  }
  if (Notification.permission === "denied") {
    throw new PushError(
      "blocked",
      "Notifications are blocked for this site. Allow them in your browser's site settings, then try again.",
    );
  }

  const permission =
    Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") {
    throw new PushError("blocked", "Notifications were not allowed, so nothing was enabled.");
  }

  const messaging = await messagingInstance();
  const app = await firebaseApp();
  const registration = await serviceWorkerRegistration();
  const pendingFid = firstRegisteredFid(messaging, 12_000);

  const { register } = await import("firebase/messaging");
  await register(messaging, {
    vapidKey: vapidKey(),
    serviceWorkerRegistration: registration,
  });

  let fid: string;
  try {
    fid = await pendingFid;
  } catch {
    // Same installation, read directly. `onRegistered` only fires on a
    // registration *event*; an installation that was already registered before
    // this page load may stay quiet, and the id is still what FCM will accept.
    const { getInstallations, getId } = await import("firebase/installations");
    fid = await getId(getInstallations(app));
  }

  if (!fid) throw new PushError("no-fid", "FCM did not return an installation id.");
  rememberFid(fid);
  return fid;
}

/** Turns notifications off for this browser: deletes the FCM registration. */
export async function disablePush(): Promise<void> {
  const messaging = await messagingInstance();
  const { unregister } = await import("firebase/messaging");
  await unregister(messaging);
  forgetFid();
}

/**
 * Re-attaches to an installation that registered on an earlier visit, without
 * prompting for permission. Also refreshes the service worker so a browser that
 * cleared it is repaired on the next visit instead of silently going quiet.
 */
export async function resumePush(): Promise<void> {
  if (!hasFirebaseWebConfig() || Notification.permission !== "granted") return;
  await serviceWorkerRegistration();
  await messagingInstance();
}

/**
 * Fires whenever FCM (re)issues this installation's id — including a fresh id
 * after the browser dropped the old registration. The caller uploads it to the
 * server, which is why this is a subscription and not a one-shot read.
 */
export function watchRegistered(handler: (fid: string) => void): () => void {
  let stopped = false;
  let unsubscribe: (() => void) | null = null;

  void (async () => {
    const [{ onRegistered }, messaging] = await Promise.all([
      import("firebase/messaging"),
      messagingInstance(),
    ]);
    if (stopped) return;
    unsubscribe = onRegistered(messaging, (fid) => {
      if (fid) handler(fid);
    });
  })().catch(() => {
    /* SDK unavailable: the enable() path reports the failure to the user. */
  });

  return () => {
    stopped = true;
    try {
      unsubscribe?.();
    } catch {
      /* ignore */
    }
  };
}

/**
 * Fires when FCM drops this installation. The server row is disabled, otherwise
 * every later send reports a failure for a browser that no longer exists.
 */
export function watchUnregistered(handler: (fid: string) => void): () => void {
  let stopped = false;
  let unsubscribe: (() => void) | null = null;

  void (async () => {
    const [{ onUnregistered }, messaging] = await Promise.all([
      import("firebase/messaging"),
      messagingInstance(),
    ]);
    if (stopped) return;
    unsubscribe = onUnregistered(messaging, (fid) => {
      forgetFid();
      handler(fid);
    });
  })().catch(() => {
    /* ignore */
  });

  return () => {
    stopped = true;
    try {
      unsubscribe?.();
    } catch {
      /* ignore */
    }
  };
}

export interface ForegroundNotification {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** Only same-origin paths are navigable from a toast. */
function sameOriginPath(candidate: string | undefined): string {
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//")) return "/";
  return candidate;
}

/**
 * Messages delivered while a tab is focused.
 *
 * The service worker only draws notifications when the page is hidden; when the
 * page is visible the payload arrives here instead, and the app renders its own
 * toast so the visitor is not interrupted by an OS notification for something
 * already on screen.
 */
export function watchForeground(handler: (payload: ForegroundNotification) => void): () => void {
  let stopped = false;
  let unsubscribe: (() => void) | null = null;

  void (async () => {
    const [{ onMessage }, messaging] = await Promise.all([
      import("firebase/messaging"),
      messagingInstance(),
    ]);
    if (stopped) return;
    unsubscribe = onMessage(messaging, (payload) => {
      const data = payload.data ?? {};
      const title = data.title || payload.notification?.title || "COACH";
      const body = data.body || payload.notification?.body || "";
      if (!body && !data.title) return;
      handler({
        title,
        body,
        url: sameOriginPath(data.url),
        tag: data.tag || data.url || title,
      });
    });
  })().catch(() => {
    /* ignore */
  });

  return () => {
    stopped = true;
    try {
      unsubscribe?.();
    } catch {
      /* ignore */
    }
  };
}


