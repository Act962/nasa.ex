-- Órbita Play: Quiz com ranking no telão. Só acrescenta.
ALTER TYPE "PlayGameType" ADD VALUE IF NOT EXISTS 'QUIZ';
ALTER TABLE "play_rounds" ADD COLUMN IF NOT EXISTS "quiz_correct" INTEGER;
ALTER TABLE "play_rounds" ADD COLUMN IF NOT EXISTS "score" INTEGER;
ALTER TABLE "play_rounds" ADD COLUMN IF NOT EXISTS "duration_ms" INTEGER;
CREATE INDEX IF NOT EXISTS "play_rounds_game_id_score_idx" ON "play_rounds"("game_id", "score");
