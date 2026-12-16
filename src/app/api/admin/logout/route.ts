import { NextResponse } from "next/server";
import { revokeAdminSession } from "@/lib/admin-session";

export const dynamic = "force-dynamic";

/** Clears the signed admin cookie. Basic-auth credentials live in the browser
 * and cannot be revoked here; clients using them should discard the saved
 * password as well. */
export async function POST() {
  const response = NextResponse.json({ ok: true }, {
    headers: { "Cache-Control": "no-store" },
  });
  revokeAdminSession(response);
  return response;
}
