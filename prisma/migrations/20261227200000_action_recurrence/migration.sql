-- Spec 0203: ação que se repete no Workspace.
DO $$ BEGIN
  CREATE TYPE "ActionRecurrence" AS ENUM ('DAILY', 'WEEKDAYS', 'WEEKLY', 'BIWEEKLY', 'MONTHLY');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "actions" ADD COLUMN IF NOT EXISTS "recurrence" "ActionRecurrence";
ALTER TABLE "actions" ADD COLUMN IF NOT EXISTS "recurrence_ends_at" TIMESTAMP(3);
ALTER TABLE "actions" ADD COLUMN IF NOT EXISTS "recurrence_series_id" TEXT;
ALTER TABLE "actions" ADD COLUMN IF NOT EXISTS "recurrence_next_action_id" TEXT;
CREATE INDEX IF NOT EXISTS "actions_recurrence_series_id_idx" ON "actions"("recurrence_series_id");
