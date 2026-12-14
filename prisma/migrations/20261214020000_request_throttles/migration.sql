-- Shared throttles for anonymous writes. Additive and re-runnable.
CREATE TABLE IF NOT EXISTS "RequestThrottle" (
    "key"      TEXT      NOT NULL,
    "count"    INTEGER   NOT NULL DEFAULT 1,
    "resetAt"  TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RequestThrottle_pkey" PRIMARY KEY ("key")
);

CREATE INDEX IF NOT EXISTS "RequestThrottle_resetAt_idx"
    ON "RequestThrottle"("resetAt");
