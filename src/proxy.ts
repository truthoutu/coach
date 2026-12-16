import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_PASSWORD_NAMES,
  adminCredentialPresence,
  adminPassword,
} from "./lib/adminAuth";
import { isAdminAuthorized } from "./lib/admin-session";

const digest = (value: string) => createHash("sha256").update(value).digest();

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // The sign-in screen and its API must be reachable before a session exists.
  if (path === "/admin/login" || path === "/api/admin/login" || path === "/api/admin/logout") {
    return NextResponse.next();
  }
  const read = request.method === "GET" || request.method === "HEAD";
  if (read && (path === "/api/products" || path === "/api/campaigns")) return NextResponse.next();
  if (path === "/api/orders" && request.method === "POST") return NextResponse.next();

  // Bot key bypass: bots authenticate via x-agent-key (agentGuard in the route),
  // not via the admin Basic password used by /admin and human POSTs.
  const agentKey = request.headers.get("x-agent-key");
  const expectedAgentKey = process.env.AGENT_API_KEY;
  if (agentKey && expectedAgentKey && timingSafeEqual(digest(agentKey), digest(expectedAgentKey))) {
    return NextResponse.next();
  }

  const password = adminPassword();

  // A missing variable is a deployment fault, not a rejected credential. Fail
  // closed either way, but distinguish the two: answering 401 "sign-in required"
  // here sends the operator hunting for a password that cannot possibly work,
  // because the server has nothing to compare it against.
  if (!password) {
    // Names only — never values. The operator cannot see this deployment's
    // environment from outside, and guessing which look-alike variable arrived
    // is what turned this into a long hunt.
    console.warn(`[admin-auth] sign-in blocked, no password configured. ${adminCredentialPresence()}`);
    return new NextResponse(
      "Administrator sign-in is not configured on this server: " +
        `${ADMIN_PASSWORD_NAMES.join(" and ")} are empty. ` +
        "Set one of them in the hosting environment and redeploy.",
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!isAdminAuthorized(request.headers, password)) {
    // Redirect browsers to the real sign-in page. API callers get a plain 401
    // instead of a Basic challenge, which is what triggered the confusing
    // browser dialog in the first place.
    if (read && !path.startsWith("/api/")) {
      return NextResponse.redirect(new URL("/admin/login", request.url));
    }
    return new NextResponse("Administrator sign-in required.", { status: 401, headers: {
      "Cache-Control": "no-store",
    } });
  }

  if (!read && request.headers.get("origin") && request.headers.get("origin") !== request.nextUrl.origin) {
    return new NextResponse(null, { status: 403 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*", "/api/orders", "/api/bots", "/api/upload", "/api/products", "/api/campaigns"],
};
