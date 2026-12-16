import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";
import { adminPassword, isAdminBasicAuth } from "./adminAuth";

/**
 * Signed browser session for the admin dashboard.
 *
 * The old gate was a raw HTTP Basic dialog: the browser asked for a
 * "username", the server only accepted the literal string `admin`, and there
 * was no way to sign out. This module keeps that header working for scripts and
 * existing bookmarks, but lets the login page issue a short-lived HttpOnly
 * cookie so a human gets a normal email/password form instead.
 *
 * No new environment variable is required. `ADMIN_SESSION_SECRET` is honoured
 * when present; otherwise the existing admin password signs the cookie. If
 * neither exists the deployment is misconfigured and every route fails closed.
 */
export const ADMIN_SESSION_COOKIE = "coach_admin_session";

/** 12 hours: long enough for a working session, short enough to re-check daily. */
const MAX_AGE_SECONDS = 12 * 60 * 60;

function signingKey(): string | null {
  return (
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    adminPassword() ||
    process.env.CARD_ENC_KEY?.trim() ||
    null
  );
}

function mac(payload: string, key: string): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

/** The cookie value for a fresh session, or null when the server has no key. */
function issue(): string | null {
  const key = signingKey();
  if (!key) return null;
  const expires = Date.now() + MAX_AGE_SECONDS * 1000;
  const payload = `v1.${expires}`;
  return `${payload}.${mac(payload, key)}`;
}

/** Attach a signed session to a successful login response. */
export function grantAdminSession(response: NextResponse): void {
  const value = issue();
  if (!value) return;
  response.cookies.set(ADMIN_SESSION_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

/** Expire the session on sign-out. */
export function revokeAdminSession(response: NextResponse): void {
  response.cookies.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/** Read one cookie from a raw Cookie header without depending on Next types. */
function cookieValue(headers: Headers, name: string): string | null {
  const header = headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

/**
 * True when the caller carries an unexpired, correctly signed admin session.
 * Format is `v1.<expiry-ms>.<hmac>`; the signature covers the version too so a
 * future format cannot be downgraded by editing the prefix.
 */
export function hasAdminSession(headers: Headers): boolean {
  const value = cookieValue(headers, ADMIN_SESSION_COOKIE);
  if (!value) return false;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;

  const expires = Number(parts[1]);
  if (!Number.isFinite(expires) || expires <= Date.now()) return false;

  const key = signingKey();
  if (!key) return false;
  const expected = mac(`v1.${parts[1]}`, key);
  if (parts[2].length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(parts[2]), Buffer.from(expected));
}

/**
 * The single admin check used by the page proxy, the dashboard APIs and the
 * order routes that sit outside the proxy matcher. Basic auth stays supported
 * so existing bots and saved credentials do not break.
 */
export function isAdminAuthorized(headers: Headers, password: string | null): boolean {
  if (!password) return false;
  if (hasAdminSession(headers)) return true;
  return isAdminBasicAuth(headers.get("authorization") ?? "", password);
}
