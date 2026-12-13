import "server-only";

import type { Prisma } from "@prisma/client";
import { hasDatabase, prisma } from "@/lib/prisma";
import { KNOWN_ANNOUNCEMENT_TOPICS, isPrivilegedTopic, receivesBroadcast } from "@/lib/push/topics";

export { isPrivilegedTopic };

/**
 * Server half of web push — the one place that talks to the Firebase Admin SDK.
 *
 * Nothing else in the app imports `firebase-admin`: features call the helpers
 * exported here (`notifyEmail`, `notifyFids`, `broadcast`) and stay unaware of
 * FCM. Credentials never leave this module, and this module is `server-only`,
 * so a client component that imports it fails the build instead of shipping the
 * service account to a browser.
 *
 * Messages are DATA-ONLY (no `notification` field). The service worker renders
 * the notification itself, which is what makes the dedupe tag and the click
 * destination work — see `public/firebase-messaging-sw.js`.
 */

export interface PushPayload {
  title: string;
  body: string;
  /** Same-origin path opened when the notification is clicked. */
  url?: string;
  /** Collapses repeats of the same event into one notification. */
  tag?: string;
  /** TRANSACTIONAL | ANNOUNCEMENT | TEST — recorded with the send. */
  kind?: string;
  /** Overrides the icon shown by the OS. Defaults to the site icon. */
  icon?: string;
}

export interface PushDeliveryFailure {
  fid: string;
  code: string;
  message: string;
  /** True when FCM says this installation will never accept another message. */
  permanent: boolean;
}

export interface PushResult {
  requested: number;
  /** FIDs FCM accepted for delivery — not a claim that anyone saw it. */
  accepted: number;
  failed: number;
  failures: PushDeliveryFailure[];
  /** Set when nothing was attempted, e.g. no credentials or no recipients. */
  skipped?: string;
}

interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

/**
 * Why the server cannot send. Reported to the admin console so a misconfigured
 * deployment says which variable is wrong instead of a bare `configured: false`.
 */
export type PushConfigProblem =
  | "missing-service-account"
  | "invalid-service-account-json"
  | "incomplete-service-account";

export interface PushConfigStatus {
  /** True when a send has credentials to work with. */
  configured: boolean;
  source: "service-account-json" | "separate-fields" | "application-default" | "none";
  problem: PushConfigProblem | null;
}

const PEM_NEWLINE = /\\n/g;

/** Env values for PEM keys arrive either with real newlines or with `\n` pairs. */
function normalizeKey(input: string): string {
  return input.includes("\\n") ? input.replace(PEM_NEWLINE, "\n") : input;
}

/**
 * Reads the service account from the environment.
 *
 * Two shapes are supported because hosts differ: one JSON blob
 * (`FIREBASE_SERVICE_ACCOUNT_JSON`, the documented path) or the three fields
 * (`FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`).
 *
 * The parse is defensive on purpose — this runs on every send attempt, and a
 * bad value must degrade to "cannot send, here is why", never to a crash:
 *   - surrounding whitespace (a trailing newline from a shell or env UI),
 *   - a double-encoded value (the JSON pasted with its outer quotes, so
 *     `JSON.parse` returns a *string* rather than an object),
 *   - a key escaped twice (`\\n`), which would otherwise reach OpenSSL as
 *     literal backslashes and fail with an unhelpful PEM error.
 *
 * Nothing here is ever logged or returned in full: the result carries the
 * project id, the client email and the key only as far as `messaging()`.
 */
function readServiceAccount(): { account: ServiceAccount | null } & PushConfigStatus {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (json) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
      // Double-encoded: the whole JSON came through as a quoted string.
      if (typeof parsed === "string") parsed = JSON.parse(parsed);
    } catch {
      // Not fatal: the module still imports cleanly in every route that uses it.
      console.error("[push] FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON");
      return { account: null, configured: false, source: "none", problem: "invalid-service-account-json" };
    }

    const fields = (parsed ?? {}) as Record<string, unknown>;
    const projectId = String(fields.project_id ?? fields.projectId ?? "").trim();
    const clientEmail = String(fields.client_email ?? fields.clientEmail ?? "").trim();
    const privateKey = String(fields.private_key ?? fields.privateKey ?? "").trim();

    if (!projectId || !clientEmail || !privateKey) {
      console.error(
        "[push] FIREBASE_SERVICE_ACCOUNT_JSON is missing project_id, client_email or private_key",
      );
      return { account: null, configured: false, source: "none", problem: "incomplete-service-account" };
    }

    return {
      account: { projectId, clientEmail, privateKey: normalizeKey(privateKey) },
      configured: true,
      source: "service-account-json",
      problem: null,
    };
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();
  if (projectId && clientEmail && privateKey) {
    return {
      account: { projectId, clientEmail, privateKey: normalizeKey(privateKey) },
      configured: true,
      source: "separate-fields",
      problem: null,
    };
  }

  // Last resort: Application Default Credentials, e.g. GOOGLE_APPLICATION_CREDENTIALS
  // pointing at a mounted file, or the metadata server on GCP/Cloud Run.
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    return { account: null, configured: true, source: "application-default", problem: null };
  }

  return { account: null, configured: false, source: "none", problem: "missing-service-account" };
}

/**
 * Memoised on the raw environment values, so a request does not re-parse the
 * JSON while a changed value (or a fresh dev-server env) is still picked up.
 */
let cachedFor: string | null = null;
let cached: ({ account: ServiceAccount | null } & PushConfigStatus) | null = null;

function pushConfig(): { account: ServiceAccount | null } & PushConfigStatus {
  const raw = [
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? "",
    process.env.FIREBASE_PROJECT_ID ?? "",
    process.env.FIREBASE_CLIENT_EMAIL ?? "",
    process.env.FIREBASE_PRIVATE_KEY ? "1" : "",
    process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "",
  ].join("\u0000");

  if (cachedFor !== raw || cached === null) {
    cached = readServiceAccount();
    cachedFor = raw;
  }
  return cached;
}

/** True when the server can actually send. Drives the admin console's banner. */
export function pushConfigured(): boolean {
  return pushConfig().configured;
}

/** Configured-or-not *plus the reason*, for `/api/admin/push` and the console. */
export function pushConfiguration(): PushConfigStatus {
  const { configured, source, problem } = pushConfig();
  return { configured, source, problem };
}

type AdminMessaging = import("firebase-admin/messaging").Messaging;

let messagingPromise: Promise<AdminMessaging> | null = null;

/**
 * Lazily initialises the Admin app once per process. Re-initialising on every
 * request would leak an app per call and eventually exhaust connections.
 */
async function messaging(): Promise<AdminMessaging> {
  if (!messagingPromise) {
    messagingPromise = (async () => {
      const { getApps, initializeApp, cert, applicationDefault } = await import("firebase-admin/app");
      const { getMessaging } = await import("firebase-admin/messaging");

      // Initialize once per process: `initializeApp` on a live default app
      // throws, and a second app would double the credential refreshes.
      const apps = getApps();
      if (apps.length > 0) return getMessaging(apps[0]);

      const { account } = pushConfig();
      const app = initializeApp(
        account
          ? {
              credential: cert({
                projectId: account.projectId,
                clientEmail: account.clientEmail,
                privateKey: account.privateKey,
              }),
            }
          : { credential: applicationDefault() },
      );
      return getMessaging(app);
    })().catch((error) => {
      // Allow a later request to retry after a transient failure.
      messagingPromise = null;
      throw error;
    });
  }
  return messagingPromise;
}

/** Absolute link for `webpush.fcmOptions`; a relative path is rejected by FCM. */
function absoluteUrl(path: string | undefined): string | undefined {
  if (!path) return undefined;
  const base = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://coachbagoutlets.com";
  try {
    return new URL(path, base).href;
  } catch {
    return undefined;
  }
}

/** FCM caps a batch at 500 messages; longer lists are sent in slices. */
const BATCH_SIZE = 500;

/**
 * Codes that mean "this installation is gone" rather than "this attempt failed".
 * They disable the row so the next send does not spend a slot on a dead FID.
 */
function isPermanentFailure(code: string): boolean {
  return /not-registered|unregistered|invalid-argument|invalid-registration|sender-id-mismatch/i.test(
    code,
  );
}

function failureCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && code) return code;
  }
  return "messaging/unknown";
}

function failureMessage(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 300);
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message.slice(0, 300);
  }
  return "unknown error";
}

/**
 * Sends one payload to a set of FIDs.
 *
 * `fids` are FIDs from `onRegistered()`, not legacy registration tokens — the
 * Admin SDK's `FidMessage` is the current target shape and `TokenMessage` is
 * deprecated in this version.
 */
async function deliver(
  fids: string[],
  payload: PushPayload,
  audience: string,
): Promise<PushResult> {
  const requested = fids.length;
  if (requested === 0) {
    return { requested: 0, accepted: 0, failed: 0, failures: [], skipped: "no-recipients" };
  }
  if (!pushConfigured()) {
    return { requested, accepted: 0, failed: 0, failures: [], skipped: "firebase-not-configured" };
  }

  let admin: AdminMessaging;
  try {
    admin = await messaging();
  } catch (error) {
    console.error("[push] could not initialise the Firebase Admin app:", error);
    return { requested, accepted: 0, failed: 0, failures: [], skipped: "firebase-init-failed" };
  }

  const link = absoluteUrl(payload.url);
  const kind = payload.kind ?? "ANNOUNCEMENT";
  const failures: PushDeliveryFailure[] = [];
  let accepted = 0;

  for (let offset = 0; offset < fids.length; offset += BATCH_SIZE) {
    const chunk = fids.slice(offset, offset + BATCH_SIZE);
    const messages = chunk.map((fid) => ({
      fid,
      data: {
        title: payload.title,
        body: payload.body,
        url: payload.url ?? "/",
        tag: payload.tag ?? `coach-${kind.toLowerCase()}`,
        kind,
        ...(payload.icon ? { icon: payload.icon } : {}),
      },
      webpush: {
        // Transactional updates (an order) may wake a sleeping device; an
        // announcement must not.
        headers: { Urgency: kind === "TRANSACTIONAL" ? "high" : "normal", TTL: "86400" },
        ...(link ? { fcmOptions: { link } } : {}),
      },
    }));

    try {
      const response = await admin.sendEach(messages);
      accepted += response.successCount;
      response.responses.forEach((result, index) => {
        if (result.success) return;
        const code = failureCode(result.error);
        failures.push({
          fid: chunk[index],
          code,
          message: failureMessage(result.error),
          permanent: isPermanentFailure(code),
        });
      });
    } catch (error) {
      // A whole-batch rejection (bad credentials, quota) is reported per FID so
      // the caller's counts still add up to what it asked for.
      const code = failureCode(error);
      const message = failureMessage(error);
      for (const fid of chunk) {
        failures.push({ fid, code, message, permanent: false });
      }
    }
  }

  const result: PushResult = {
    requested,
    accepted,
    failed: failures.length,
    failures: failures.slice(0, 50),
  };

  await retireDeadInstallations(failures);
  await recordSend(payload, audience, result);
  return result;
}

/** Disables installations FCM reported as permanently gone. */
async function retireDeadInstallations(failures: PushDeliveryFailure[]): Promise<void> {
  if (!hasDatabase()) return;
  const byCode = new Map<string, string[]>();
  for (const failure of failures) {
    if (!failure.permanent) continue;
    const list = byCode.get(failure.code) ?? [];
    list.push(failure.fid);
    byCode.set(failure.code, list);
  }
  for (const [code, fids] of byCode) {
    await prisma.pushInstallation
      .updateMany({
        where: { fid: { in: fids } },
        data: { enabled: false, lastError: code, failureCount: { increment: 1 } },
      })
      .catch((error) => console.error("[push] could not retire dead installations:", error));
  }
}

/** Writes the send to the log the admin console reads. Never fails a send. */
async function recordSend(payload: PushPayload, audience: string, result: PushResult): Promise<void> {
  if (!hasDatabase()) return;
  await prisma.pushNotification
    .create({
      data: {
        kind: payload.kind ?? "ANNOUNCEMENT",
        title: payload.title.slice(0, 200),
        body: payload.body.slice(0, 1000),
        url: payload.url ?? null,
        audience: audience.slice(0, 200),
        requested: result.requested,
        accepted: result.accepted,
        failed: result.failed,
        details:
          result.failures.length > 0
            ? ({ failures: result.failures } as unknown as Prisma.InputJsonObject)
            : undefined,
      },
    })
    .catch((error) => console.error("[push] could not record the send:", error));
}

// ── The API the rest of the app calls ────────────────────────────────────────

/** One specific browser. Used by "send a test to this device". */
export async function notifyFid(fid: string, payload: PushPayload): Promise<PushResult> {
  return deliver([fid], payload, "one-installation");
}

/** An explicit set of browsers (the admin "selected recipients" case). */
export async function notifyFids(fids: string[], payload: PushPayload): Promise<PushResult> {
  return deliver([...new Set(fids)], payload, `selected:${new Set(fids).size}`);
}

/**
 * Every enabled browser an address has registered.
 *
 * This is the storefront's idea of "a user": there are no accounts, so the
 * order email is the identity — a customer who enabled push on a laptop and a
 * phone gets both, because both rows carry that address.
 */
export async function notifyEmail(email: string, payload: PushPayload): Promise<PushResult> {
  const address = email.trim().toLowerCase();
  if (!address.includes("@")) {
    return { requested: 0, accepted: 0, failed: 0, failures: [], skipped: "invalid-email" };
  }
  if (!hasDatabase()) {
    return { requested: 0, accepted: 0, failed: 0, failures: [], skipped: "no-database" };
  }

  const rows = await prisma.pushInstallation.findMany({
    where: { email: address, enabled: true },
    select: { fid: true },
  });
  return deliver(
    rows.map((row) => row.fid),
    payload,
    `email:${address}`,
  );
}

/**
 * Every enabled installation, optionally narrowed to one opt-in topic.
 *
 * Topic selection is a column on `PushInstallation` rather than an FCM topic
 * subscription: FCM topics are managed with registration tokens, and this app
 * registers by FID. Filtering here keeps one source of truth.
 *
 * Two rules, both load-bearing:
 *
 *   - A visitor who has never touched preferences (`allTopics`) receives every
 *     ordinary announcement — but never a privileged one. Admin alerts have no
 *     default audience; a device that has not explicitly asked for them is not
 *     an admin device.
 *   - A visitor who has chosen topics receives exactly those. An empty
 *     `topics` array with `allTopics = false` means "none", not "all", so
 *     unchecking the last box narrows rather than widens.
 *
 * The decision itself lives in `topics.ts` so it can be tested without a
 * database; this function only turns it into a query.
 */
export async function broadcast(
  payload: PushPayload,
  options: { topic?: string } = {},
): Promise<PushResult> {
  if (!hasDatabase()) {
    return { requested: 0, accepted: 0, failed: 0, failures: [], skipped: "no-database" };
  }

  const topic = options.topic?.trim().toLowerCase();
  const privileged = topic ? isPrivilegedTopic(topic) : false;

  const rows = await prisma.pushInstallation.findMany({
    where: {
      enabled: true,
      ...(topic
        ? {
            OR: [
              { topics: { has: topic } },
              // The receive-all default only ever widens to ordinary topics.
              ...(privileged ? [] : [{ allTopics: true }]),
            ],
          }
        : {}),
    },
    select: { fid: true },
  });

  return deliver(
    rows.map((row) => row.fid),
    payload,
    topic ? `all:${topic}` : "all",
  );
}

export interface PushAudienceSummary {
  /** Enabled installations that could be sent to right now. */
  reachable: number;
  /** Rows that exist but are off (opted out, or retired after a failure). */
  disabled: number;
  /** Distinct addresses with at least one enabled installation. */
  addresses: number;
  topics: Record<string, number>;
}

/** Counts for the admin console. Deliberately counts rows, not people. */
export async function audienceSummary(): Promise<PushAudienceSummary | null> {
  if (!hasDatabase()) return null;

  const [reachable, disabled, withEmail, topicRows] = await Promise.all([
    prisma.pushInstallation.count({ where: { enabled: true } }),
    prisma.pushInstallation.count({ where: { enabled: false } }),
    prisma.pushInstallation.findMany({
      where: { enabled: true, email: { not: null } },
      select: { email: true },
      distinct: ["email"],
    }),
    prisma.pushInstallation.findMany({
      where: { enabled: true },
      select: { topics: true, allTopics: true },
    }),
  ]);

  // Counts reflect who a send would actually reach, using the same rules as
  // `broadcast()`: explicit subscribers plus — for ordinary topics only — the
  // rows that never chose anything. A privileged topic has no default audience,
  // so its number is honest about how few admin devices exist.
  const topics: Record<string, number> = {};
  for (const topic of KNOWN_ANNOUNCEMENT_TOPICS) {
    topics[topic] = topicRows.filter((row) => receivesBroadcast(row, topic)).length;
  }

  return { reachable, disabled, addresses: withEmail.length, topics };
}


