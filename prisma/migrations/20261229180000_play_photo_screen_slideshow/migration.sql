-- Foto Totem: aceite e situação da foto no slide do totem parado (spec 0213). Só acrescenta.
CREATE TYPE "PlayScreenStatus" AS ENUM ('PENDING', 'APPROVED', 'HIDDEN');

ALTER TABLE "play_rounds" ADD COLUMN "screen_consent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "play_rounds" ADD COLUMN "screen_status" "PlayScreenStatus";

CREATE INDEX "play_rounds_game_id_screen_status_played_at_idx" ON "play_rounds"("game_id", "screen_status", "played_at");
