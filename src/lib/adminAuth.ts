/**
 * The one place that decides what the admin password is.
 *
 * The canonical name is `STORE_ADMIN_PASSWORD`. `ADMIN_PASSWORD` is accepted as
 * an alias because that is the name people reach for first, and a variable under
 * a name nothing reads is indistinguishable from no variable at all — which is
 * exactly how a *configured* deployment came to look like a rejected password.
 *
 * Both gates import from here (`src/proxy.ts` for pages, `src/lib/agentAuth.ts`
 * for route handlers) so they can never disagree about which variable counts.
 */

/** Checked in order; the first one that has a value wins. */
export const ADMIN_PASSWORD_NAMES = ["STORE_ADMIN_PASSWORD", "ADMIN_PASSWORD"] as const;

/**
 * Optional admin sign-in id. When no email is configured the dashboard uses the
 * literal `admin` id, which is what the Basic-auth contract has always used.
 * Accepting both means a host that sets an email does not break older bookmarks.
 */
export const ADMIN_EMAIL_NAMES = ["STORE_ADMIN_EMAIL", "ADMIN_EMAIL"] as const;

export function adminEmail(): string | null {
  for (const name of ADMIN_EMAIL_NAMES) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return null;
}

/** The id shown on the sign-in screen. Never a secret. */
export function adminLoginId(): string {
  return adminEmail() ?? "admin";
}

/**
 * The configured admin password, trimmed, or `null` when none is set.
 *
 * Trimming is deliberate: a trailing newline or space surviving a paste into a
 * hosting dashboard is invisible in every UI that displays it and silently
 * breaks the comparison.
 */
export function adminPassword(): string | null {
  for (const name of ADMIN_PASSWORD_NAMES) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return null;
}

const safeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

/**
 * `Basic <base64>` → the decoded `user:password` string, or `null`.
 *
 * Decoded rather than compared against a freshly built header so a lowercase
 * scheme, missing base64 padding or a proxy rewriting the header cannot be
 * mistaken for a wrong password.
 */
export function basicCredentials(header: string): string | null {
  const space = header.indexOf(" ");
  if (space < 1) return null;
  if (header.slice(0, space).toLowerCase() !== "basic") return null;
  const encoded = header.slice(space + 1).trim();
  if (!encoded) return null;
  const decoded = Buffer.from(encoded, "base64").toString("utf8");
  return decoded.includes(":") ? decoded : null;
}

/**
 * True when the header carries `admin:<password>`.
 *
 * The username is always `admin` and is not configurable — it is part of the
 * published contract of this dashboard, so there is nothing to guess.
 */
export function isAdminBasicAuth(header: string, password: string): boolean {
  const supplied = basicCredentials(header);
  return supplied !== null && safeEqual(supplied, `admin:${password}`);
}

/**
 * Names only, never values — safe to write to server logs.
 *
 * When sign-in is misconfigured the operator needs to know which of the
 * look-alike variables the deployment actually received; guessing between them
 * from outside is impossible.
 */
export function adminCredentialPresence(): string {
  const names = [...ADMIN_PASSWORD_NAMES, "AGENT_API_KEY", "ADMIN_API_KEY"];
  return names.map((name) => `${name}=${process.env[name]?.trim() ? "set" : "missing"}`).join(" ");
}
