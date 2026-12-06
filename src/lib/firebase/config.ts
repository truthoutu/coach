/**
 * Firebase web config — the values the browser SDK needs to identify the
 * project.
 *
 * These are PUBLIC by definition: `NEXT_PUBLIC_*` is inlined into the bundle
 * that every visitor downloads, and the Firebase web API key is an identifier,
 * not a secret. Nothing here can send a notification — that requires the
 * service account, which lives only on the server (`lib/push/messaging.ts`).
 *
 * The reads must stay spelled out as literal `process.env.NEXT_PUBLIC_X`
 * accesses: Next replaces those at build time, and a dynamic lookup would
 * silently produce `undefined` in the browser bundle.
 */

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

/**
 * Where the FCM service worker is served from.
 *
 * Declared here rather than next to the browser helper so server routes can
 * import it without pulling a `"use client"` module (and through it, the whole
 * client SDK) into a server bundle.
 */
export const SERVICE_WORKER_PATH = "/firebase-messaging-sw.js";

/** Trimmed value, or `""` when unset — the SDK rejects `undefined`. */
function value(input: string | undefined): string {
  return (input ?? "").trim();
}

export function firebaseWebConfig(): FirebaseWebConfig {
  return {
    apiKey: value(process.env.NEXT_PUBLIC_FIREBASE_API_KEY),
    authDomain: value(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN),
    projectId: value(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID),
    storageBucket: value(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: value(process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID),
    appId: value(process.env.NEXT_PUBLIC_FIREBASE_APP_ID),
    measurementId: value(process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID) || undefined,
  };
}

/**
 * True when the project identifiers and the VAPID key are all present.
 *
 * `messagingSenderId` is checked explicitly because it is what FCM routes on:
 * every other field can be blank and a send still fails at registration without
 * saying why. When this is false the UI hides the opt-in instead of offering a
 * button that cannot work.
 */
export function hasFirebaseWebConfig(config: FirebaseWebConfig = firebaseWebConfig()): boolean {
  return Boolean(
    config.apiKey &&
      config.projectId &&
      config.messagingSenderId &&
      config.appId &&
      vapidKey(),
  );
}

/** Web Push certificate ("VAPID key pair") public key from the Firebase console. */
export function vapidKey(): string {
  return value(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY);
}

/**
 * Which public variables are missing, by name.
 *
 * The browser half fails silently when one is absent — the opt-in control is
 * hidden rather than offering a button that cannot complete registration — so
 * the admin console reports the names instead of leaving "the button is gone"
 * with no explanation. Reads `NEXT_PUBLIC_*` on the server, which Next populates
 * from the same env at build time.
 */
export function missingFirebaseWebConfig(): string[] {
  const config = firebaseWebConfig();
  const missing: string[] = [];
  if (!config.apiKey) missing.push("NEXT_PUBLIC_FIREBASE_API_KEY");
  if (!config.authDomain) missing.push("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN");
  if (!config.projectId) missing.push("NEXT_PUBLIC_FIREBASE_PROJECT_ID");
  if (!config.messagingSenderId) missing.push("NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID");
  if (!config.appId) missing.push("NEXT_PUBLIC_FIREBASE_APP_ID");
  if (!vapidKey()) missing.push("NEXT_PUBLIC_FIREBASE_VAPID_KEY");
  return missing;
}
