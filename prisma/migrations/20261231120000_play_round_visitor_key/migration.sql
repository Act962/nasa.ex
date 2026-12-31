-- Chave do visitante do Foto Totem (spec 0216). Só acrescenta.
ALTER TABLE "play_rounds" ADD COLUMN "visitor_key_hash" TEXT;
CREATE INDEX "play_rounds_game_id_visitor_key_hash_created_at_idx" ON "play_rounds"("game_id", "visitor_key_hash", "created_at");
