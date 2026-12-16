/**
 * Shared secret for every bot → app call.
 *
 * `/api/products` was a public write endpoint: anybody could POST a product or
 * `DELETE /api/products?id=…` the whole catalogue. The bots need to write, so
 * the guard has to exist before the first bot is pointed at it.
 */

import { adminPassword } from "./adminAuth";
import { isAdminAuthorized } from "./admin-session";

/** Constant-time-ish compare; avoids `===` early-exit timing on the key. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function isAgent(request: Request): boolean {
  const key = request.headers.get("x-agent-key");
  const expected = process.env.AGENT_API_KEY;
  if (!key || !expected) return false;
  return safeEqual(key, expected);
}

/** Returns a 401 `Response` to return early, or `null` when the caller is a bot. */
export function agentGuard(request: Request): Response | null {
  if (!process.env.AGENT_API_KEY) {
    // Misconfiguration must not silently open the write path.
    return Response.json(
      { error: "AGENT_API_KEY is not configured on the server" },
      { status: 503 },
    );
  }
  if (!isAgent(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return null;
}

/** `BOT_KILL_SWITCH=1` stops every worker at the top of its run. */
export function killSwitch(): boolean {
  return process.env.BOT_KILL_SWITCH === "1" || process.env.BOT_KILL_SWITCH === "true";
}

/**
 * Human behind `/admin`.
 *
 * `src/proxy.ts` already gates `/admin` and the write methods on Basic auth, but
 * the route handler runs *after* the proxy and cannot see that decision — only
 * the header. So it re-checks the same credential here. Without this, a product
 * added from `/admin` was rejected by `agentGuard` (401) because a browser
 * cannot present `x-agent-key`: the dashboard looked editable and silently was
 * not.
 */
export function isAdmin(request: Request): boolean {
  // Same resolver as `src/proxy.ts` — trimmed, and accepting either variable
  // name — so the page gate and the route re-check cannot disagree.
  const password = adminPassword();
  if (!password) return false;
  return isAdminAuthorized(request.headers, password);
}

/**
 * Write gate for catalogue endpoints reachable from both sides: a bot with
 * `x-agent-key`, or the signed-in admin. Returns a `Response` to send early.
 */
export function writeGuard(request: Request): Response | null {
  if (!process.env.AGENT_API_KEY && !adminPassword()) {
    // Misconfiguration must not silently open the write path.
    return Response.json(
      { error: "Neither AGENT_API_KEY nor an admin password (STORE_ADMIN_PASSWORD / ADMIN_PASSWORD) is configured" },
      { status: 503 },
    );
  }
  if (isAgent(request) || isAdmin(request)) return null;
  return Response.json({ error: "unauthorized" }, { status: 401 });
}

/** Human (admin) guard, for endpoints the owner calls by hand. */
export function adminGuard(request: Request): Response | null {
  const expected = process.env.ADMIN_API_KEY;
  if (!expected) {
    return Response.json({ error: "ADMIN_API_KEY is not configured" }, { status: 503 });
  }
  const key = request.headers.get("x-admin-key");
  if (!key || !safeEqual(key, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return null;
}
