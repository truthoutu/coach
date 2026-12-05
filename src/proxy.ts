import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const digest = (value: string) => createHash("sha256").update(value).digest();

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

  const password = process.env.STORE_ADMIN_PASSWORD;
  const expected = "Basic " + Buffer.from("admin:" + (password ?? "")).toString("base64");
  const supplied = request.headers.get("authorization") ?? "";
  if (!password || !timingSafeEqual(digest(expected), digest(supplied))) {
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
