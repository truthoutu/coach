import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * `Basic <base64>` → the decoded `user:password` string, or `null`.
 *
 * Parsed rather than string-compared against a freshly built header so that a
 * lowercase `basic` scheme, missing base64 padding or different casing from a
 * proxy cannot be mistaken for a wrong password.
 */
function basicCredentials(header: string): string | null {
  const space = header.indexOf(" ");
  if (space < 1) return null;
  if (header.slice(0, space).toLowerCase() !== "basic") return null;
  const encoded = header.slice(space + 1).trim();
  if (!encoded) return null;
  const decoded = Buffer.from(encoded, "base64").toString("utf8");
  return decoded.includes(":") ? decoded : null;
}

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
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

  // Trimmed: a trailing newline or space surviving a paste into a hosting
  // dashboard's env UI is the single most common reason a correct password is
  // rejected, and it is invisible in every UI that displays it.
  const password = process.env.STORE_ADMIN_PASSWORD?.trim();

  // A missing variable is a deployment fault, not a rejected credential. Fail
  // closed either way, but distinguish the two: answering 401 "sign-in required"
  // here sends the operator hunting for a password that cannot possibly work,
  // because the server has nothing to compare it against.
  if (!password) {
    return new NextResponse(
      "Administrator sign-in is not configured on this server: STORE_ADMIN_PASSWORD is empty. " +
        "Set that exact name in the hosting environment and redeploy " +
        "(similar-looking names such as ADMIN_PASSWORD are not read by this app).",
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Compared after decoding so the stored value and the typed one are held to
  // exactly the same rules (`user:password`, no scheme/casing artefacts).
  const supplied = basicCredentials(request.headers.get("authorization") ?? "");
  if (!supplied || !timingSafeEqual(digest(`admin:${password}`), digest(supplied))) {
    return new NextResponse("Administrator sign-in required.", { status: 401, headers: {
      "WWW-Authenticate": 'Basic realm="Store administration", charset="UTF-8"',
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
