-- Números (funis) por onde a conversa já passou (spec 0214).
ALTER TABLE "conversations" ADD COLUMN "previous_tracking_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
