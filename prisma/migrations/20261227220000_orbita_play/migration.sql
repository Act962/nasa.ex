-- Spec 0204: Órbita Play, fase 1 (jogos de prêmio no totem).
-- CreateEnum
CREATE TYPE "PlayGameType" AS ENUM ('ROULETTE', 'SCRATCH', 'CHEST');

-- CreateEnum
CREATE TYPE "PlayLimit" AS ENUM ('ONCE', 'DAILY', 'UNLIMITED');

-- CreateEnum
CREATE TYPE "PlayRoundStatus" AS ENUM ('REGISTERED', 'PLAYED');

-- CreateTable
CREATE TABLE "play_games" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "type" "PlayGameType" NOT NULL,
    "name" TEXT NOT NULL,
    "form_id" TEXT,
    "brand_kit_id" TEXT,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "admin_pin_hash" TEXT,
    "play_limit" "PlayLimit" NOT NULL DEFAULT 'ONCE',
    "idle_seconds" INTEGER NOT NULL DEFAULT 60,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "play_games_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "play_prizes" (
    "id" TEXT NOT NULL,
    "game_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "image_url" TEXT,
    "color" TEXT,
    "weight" INTEGER NOT NULL DEFAULT 1,
    "stock_total" INTEGER,
    "stock_left" INTEGER,
    "is_losing" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "play_prizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "play_devices" (
    "id" TEXT NOT NULL,
    "game_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "last_seen_at" TIMESTAMP(3),
    "pin_failures" INTEGER NOT NULL DEFAULT 0,
    "pin_locked_until" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "play_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "play_rounds" (
    "id" TEXT NOT NULL,
    "game_id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "device_id" TEXT,
    "prize_id" TEXT,
    "lead_id" TEXT,
    "status" "PlayRoundStatus" NOT NULL DEFAULT 'REGISTERED',
    "client_round_id" TEXT NOT NULL,
    "phone_hash" TEXT,
    "played_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "play_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "play_games_organization_id_created_at_idx" ON "play_games"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "play_prizes_game_id_order_idx" ON "play_prizes"("game_id", "order");

-- CreateIndex
CREATE UNIQUE INDEX "play_devices_token_hash_key" ON "play_devices"("token_hash");

-- CreateIndex
CREATE INDEX "play_devices_game_id_idx" ON "play_devices"("game_id");

-- CreateIndex
CREATE UNIQUE INDEX "play_rounds_client_round_id_key" ON "play_rounds"("client_round_id");

-- CreateIndex
CREATE INDEX "play_rounds_game_id_created_at_idx" ON "play_rounds"("game_id", "created_at");

-- CreateIndex
CREATE INDEX "play_rounds_game_id_phone_hash_idx" ON "play_rounds"("game_id", "phone_hash");

-- AddForeignKey
ALTER TABLE "play_games" ADD CONSTRAINT "play_games_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "play_games" ADD CONSTRAINT "play_games_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "forms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "play_games" ADD CONSTRAINT "play_games_brand_kit_id_fkey" FOREIGN KEY ("brand_kit_id") REFERENCES "brand_kits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "play_prizes" ADD CONSTRAINT "play_prizes_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "play_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "play_devices" ADD CONSTRAINT "play_devices_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "play_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "play_rounds" ADD CONSTRAINT "play_rounds_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "play_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "play_rounds" ADD CONSTRAINT "play_rounds_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "play_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "play_rounds" ADD CONSTRAINT "play_rounds_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "play_prizes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "play_rounds" ADD CONSTRAINT "play_rounds_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

