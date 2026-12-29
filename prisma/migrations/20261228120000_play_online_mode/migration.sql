-- Órbita Play, modo online (spec 0207). Só acrescenta.
DO $$ BEGIN
  CREATE TYPE "PlayRoundChannel" AS ENUM ('TOTEM', 'ONLINE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "play_rounds"
  ADD COLUMN IF NOT EXISTS "channel" "PlayRoundChannel" NOT NULL DEFAULT 'TOTEM',
  ADD COLUMN IF NOT EXISTS "access_token_hash" TEXT,
  ADD COLUMN IF NOT EXISTS "otp_hash" TEXT,
  ADD COLUMN IF NOT EXISTS "otp_expires_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "otp_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "otp_send_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "otp_sent_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "phone_verified_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "ip_hash" TEXT,
  ADD COLUMN IF NOT EXISTS "prize_code" TEXT;

CREATE INDEX IF NOT EXISTS "play_rounds_game_id_channel_created_at_idx" ON "play_rounds"("game_id", "channel", "created_at");
CREATE INDEX IF NOT EXISTS "play_rounds_game_id_ip_hash_created_at_idx" ON "play_rounds"("game_id", "ip_hash", "created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "play_rounds_game_id_prize_code_key" ON "play_rounds"("game_id", "prize_code");
