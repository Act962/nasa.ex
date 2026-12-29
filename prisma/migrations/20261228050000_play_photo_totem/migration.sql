-- Órbita Play, fase 5 (spec 0206): Foto Totem. Só acrescenta.
ALTER TYPE "PlayGameType" ADD VALUE IF NOT EXISTS 'PHOTO';
ALTER TABLE "play_rounds" ADD COLUMN "photo_key" TEXT;
ALTER TABLE "play_rounds" ADD COLUMN "planner_post_id" TEXT;
ALTER TABLE "play_rounds" ADD COLUMN "image_consent" BOOLEAN NOT NULL DEFAULT false;
