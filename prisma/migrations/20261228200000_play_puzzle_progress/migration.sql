-- Órbita Play: progresso salvo do quebra-cabeça (spec 0209). Só acrescenta colunas.
ALTER TABLE "play_rounds" ADD COLUMN IF NOT EXISTS "puzzle_progress" JSONB;
ALTER TABLE "play_rounds" ADD COLUMN IF NOT EXISTS "puzzle_saved_at" TIMESTAMP(3);
