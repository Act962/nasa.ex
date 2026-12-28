-- Órbita Play, fase 4 (spec 0205): Bingo e Adedonha com partida ao vivo. Só acrescenta.
ALTER TYPE "PlayGameType" ADD VALUE IF NOT EXISTS 'BINGO';
ALTER TYPE "PlayGameType" ADD VALUE IF NOT EXISTS 'WORD_GAME';

CREATE TYPE "PlayLiveStatus" AS ENUM ('LOBBY', 'RUNNING', 'PAUSED', 'FINISHED');

CREATE TABLE "play_live_sessions" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "status" "PlayLiveStatus" NOT NULL DEFAULT 'LOBBY',
  "drawn_numbers" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
  "current_letter" TEXT,
  "used_letters" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "round_number" INTEGER NOT NULL DEFAULT 0,
  "round_started_at" TIMESTAMP(3),
  "round_ends_at" TIMESTAMP(3),
  "round_closed_at" TIMESTAMP(3),
  "started_at" TIMESTAMP(3),
  "finished_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "play_live_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "play_live_sessions_organization_id_game_id_created_at_idx" ON "play_live_sessions"("organization_id", "game_id", "created_at");
CREATE INDEX "play_live_sessions_code_idx" ON "play_live_sessions"("code");
-- Código da sala único só entre partidas abertas: depois de encerrada, o código pode voltar.
CREATE UNIQUE INDEX "play_live_sessions_open_code_key" ON "play_live_sessions"("code") WHERE "status" <> 'FINISHED';

ALTER TABLE "play_live_sessions" ADD CONSTRAINT "play_live_sessions_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "play_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "play_rounds" ADD COLUMN "live_session_id" TEXT;
ALTER TABLE "play_rounds" ADD COLUMN "live_data" JSONB;
CREATE INDEX "play_rounds_live_session_id_score_idx" ON "play_rounds"("live_session_id", "score");
ALTER TABLE "play_rounds" ADD CONSTRAINT "play_rounds_live_session_id_fkey" FOREIGN KEY ("live_session_id") REFERENCES "play_live_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
