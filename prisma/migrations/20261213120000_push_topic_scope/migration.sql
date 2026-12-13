-- ══════════════════════════════════════════════════════════════════════════════
-- WEB PUSH — separate "no preference yet" from "chose nothing"
--
-- Before this, `topics = '{}'` meant both "never opened the preferences panel"
-- and "unchecked the last box". The broadcast filter read that as "send me
-- everything", so unchecking a box widened the subscription instead of
-- narrowing it, and admin alerts fell through to every such row.
--
-- `allTopics` gives the empty array a distinct meaning. Additive and
-- re-runnable: existing rows default to true, which preserves today's
-- announcement behaviour exactly (they keep receiving drops/editorial), while
-- admin-* topics stop matching them because the filter no longer consults the
-- empty array at all.
-- ══════════════════════════════════════════════════════════════════════════════

ALTER TABLE "PushInstallation"
    ADD COLUMN IF NOT EXISTS "allTopics" BOOLEAN NOT NULL DEFAULT true;

-- Existing rows were written under the old rule, where an empty array meant
-- "everything". Only rows that actually picked topics should start out narrow;
-- the rest keep the broad default they already had.
UPDATE "PushInstallation"
   SET "allTopics" = false
 WHERE cardinality("topics") > 0
   AND "allTopics" = true;

CREATE INDEX IF NOT EXISTS "PushInstallation_enabled_allTopics_idx"
    ON "PushInstallation"("enabled", "allTopics");
