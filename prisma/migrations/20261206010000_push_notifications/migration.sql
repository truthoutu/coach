-- ══════════════════════════════════════════════════════════════════════════════
-- WEB PUSH — Firebase Cloud Messaging (FID-based registration)
--
-- Additive only: no existing table, column, or row is touched. Written to be
-- re-runnable, the same way the bot migrations are, because some databases were
-- built with `db push` and some with `migrate deploy`.
-- ══════════════════════════════════════════════════════════════════════════════

-- ── PushInstallation: one row per browser that opted in ──────────────────────
CREATE TABLE IF NOT EXISTS "PushInstallation" (
    "id"           TEXT NOT NULL,
    "fid"          TEXT NOT NULL,
    "userId"       TEXT,
    "email"        TEXT,
    "userAgent"    TEXT,
    "platform"     TEXT,
    "locale"       TEXT,
    "timezone"     TEXT,
    "topics"       TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "enabled"      BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError"    TEXT,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushInstallation_pkey" PRIMARY KEY ("id")
);

-- The FID is the identity FCM addresses; a unique index makes the register
-- endpoint an upsert instead of a duplicate factory.
CREATE UNIQUE INDEX IF NOT EXISTS "PushInstallation_fid_key" ON "PushInstallation"("fid");
CREATE INDEX IF NOT EXISTS "PushInstallation_email_idx" ON "PushInstallation"("email");
CREATE INDEX IF NOT EXISTS "PushInstallation_enabled_lastSeenAt_idx" ON "PushInstallation"("enabled", "lastSeenAt");

-- ── PushNotification: one row per send, with FCM's own answer ────────────────
CREATE TABLE IF NOT EXISTS "PushNotification" (
    "id"        TEXT NOT NULL,
    "kind"      TEXT NOT NULL DEFAULT 'ANNOUNCEMENT',
    "title"     TEXT NOT NULL,
    "body"      TEXT NOT NULL,
    "url"       TEXT,
    "audience"  TEXT NOT NULL,
    "requested" INTEGER NOT NULL DEFAULT 0,
    "accepted"  INTEGER NOT NULL DEFAULT 0,
    "failed"    INTEGER NOT NULL DEFAULT 0,
    "details"   JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushNotification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PushNotification_createdAt_idx" ON "PushNotification"("createdAt");
