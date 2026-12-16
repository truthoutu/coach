import { NextRequest, NextResponse } from "next/server";
import { adminEmail, adminPassword } from "@/lib/adminAuth";
import { grantAdminSession } from "@/lib/admin-session";
import { publicWriteLimit } from "@/lib/public-rate-limit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Public preflight for the sign-in screen: which ID to show and whether the
 * server has a password at all. Values only — no secrets are exposed.
 */
export function GET() {
  return NextResponse.json(
    {
      identity: adminEmail() ?? "admin",
      passwordConfigured: adminPassword() !== null,
    },
    { headers: NO_STORE },
  );
}

/**
 * Signs the admin in with the configured ID and password.
 *
 * The ID is either the optional `STORE_ADMIN_EMAIL` / `ADMIN_EMAIL`, or the
 * literal `admin` when no email is configured. Accepting both avoids the old
 * trap where the browser asked for an "email" while the server only accepted
 * the word `admin`.
 */
export async function POST(request: NextRequest) {
  const limited = await publicWriteLimit(request, "admin-login", 5, 10 * 60_000);
  if (limited) return limited;

  const password = adminPassword();
  if (!password) {
    return NextResponse.json(
      { error: "Admin sign-in is not configured on this server. Set STORE_ADMIN_PASSWORD and redeploy." },
      { status: 503, headers: NO_STORE },
    );
  }

  const body = await request.json().catch(() => null);
  const suppliedId = readString((body as Record<string, unknown> | null)?.email)
    || readString((body as Record<string, unknown> | null)?.username)
    || "";
  const suppliedPassword = readString((body as Record<string, unknown> | null)?.password);

  const configuredEmail = adminEmail()?.toLowerCase() ?? "";
  const id = suppliedId.toLowerCase();
  const validId = id === "admin" || (configuredEmail.length > 0 && id === configuredEmail);

  // One generic error for a bad ID and a bad password: the endpoint must not
  // confirm which half the caller got wrong.
  if (!validId || suppliedPassword !== password) {
    return NextResponse.json(
      { error: "That email or password is not correct." },
      { status: 401, headers: NO_STORE },
    );
  }

  const response = NextResponse.json({ ok: true }, { headers: NO_STORE });
  grantAdminSession(response);
  return response;
}
