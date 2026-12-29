-- Spec 0208: aparelho da empresa com vários jogos (jogo do momento ou menu).
DO $$ BEGIN
  CREATE TYPE "PlayDeviceMode" AS ENUM ('CURRENT_GAME', 'MENU');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "play_devices" ADD COLUMN IF NOT EXISTS "organization_id" TEXT;
ALTER TABLE "play_devices" ADD COLUMN IF NOT EXISTS "mode" "PlayDeviceMode" NOT NULL DEFAULT 'CURRENT_GAME';
ALTER TABLE "play_devices" ADD COLUMN IF NOT EXISTS "admin_pin_hash" TEXT;

-- Aparelhos antigos ficam com a empresa do jogo de hoje.
UPDATE "play_devices" AS device
SET "organization_id" = game."organization_id"
FROM "play_games" AS game
WHERE device."game_id" = game."id" AND device."organization_id" IS NULL;

ALTER TABLE "play_devices" ALTER COLUMN "organization_id" SET NOT NULL;
ALTER TABLE "play_devices" ALTER COLUMN "game_id" DROP NOT NULL;

-- Apagar o jogo não apaga mais o aparelho: ele só fica sem jogo do momento.
ALTER TABLE "play_devices" DROP CONSTRAINT IF EXISTS "play_devices_game_id_fkey";
ALTER TABLE "play_devices" ADD CONSTRAINT "play_devices_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "play_games"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "play_devices" DROP CONSTRAINT IF EXISTS "play_devices_organization_id_fkey";
ALTER TABLE "play_devices" ADD CONSTRAINT "play_devices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS "play_devices_organization_id_idx" ON "play_devices"("organization_id");

CREATE TABLE IF NOT EXISTS "play_device_games" (
  "device_id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "play_device_games_pkey" PRIMARY KEY ("device_id", "game_id"),
  CONSTRAINT "play_device_games_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "play_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "play_device_games_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "play_games"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "play_device_games_game_id_idx" ON "play_device_games"("game_id");

-- Cada aparelho antigo continua liberado no jogo de hoje (CA-5).
INSERT INTO "play_device_games" ("device_id", "game_id")
SELECT "id", "game_id" FROM "play_devices" WHERE "game_id" IS NOT NULL
ON CONFLICT DO NOTHING;
