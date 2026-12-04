-- App Ponto (spec 0159): perfil, regras de adicional e marcações. Só acrescenta.
-- CreateEnum
CREATE TYPE "TimeClockDayKind" AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY', 'HOLIDAY');

-- CreateEnum
CREATE TYPE "TimeClockRuleUnit" AS ENUM ('PER_HOUR', 'PER_DAY');

-- CreateEnum
CREATE TYPE "TimeClockRuleValueKind" AS ENUM ('PERCENT_OF_DAILY', 'FIXED');

-- CreateEnum
CREATE TYPE "TimeClockPunchSource" AS ENUM ('APP', 'MANUAL');

-- CreateTable
CREATE TABLE "time_clock_profiles" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "daily_rate_cents" INTEGER NOT NULL DEFAULT 0,
    "monday_minutes" INTEGER NOT NULL DEFAULT 480,
    "tuesday_minutes" INTEGER NOT NULL DEFAULT 480,
    "wednesday_minutes" INTEGER NOT NULL DEFAULT 480,
    "thursday_minutes" INTEGER NOT NULL DEFAULT 480,
    "friday_minutes" INTEGER NOT NULL DEFAULT 480,
    "saturday_minutes" INTEGER NOT NULL DEFAULT 0,
    "sunday_minutes" INTEGER NOT NULL DEFAULT 0,
    "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "time_clock_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "time_clock_rules" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "day_kind" "TimeClockDayKind" NOT NULL,
    "start_minute" INTEGER,
    "end_minute" INTEGER,
    "unit" "TimeClockRuleUnit" NOT NULL,
    "value_kind" "TimeClockRuleValueKind" NOT NULL,
    "percent_bps" INTEGER,
    "fixed_cents" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "time_clock_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "time_clock_punches" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "member_id" TEXT,
    "user_id" TEXT NOT NULL,
    "member_name" TEXT NOT NULL,
    "punched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "accuracy_meters" DOUBLE PRECISION,
    "source" "TimeClockPunchSource" NOT NULL DEFAULT 'APP',
    "daily_rate_cents_snapshot" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "created_by_id" TEXT NOT NULL,
    "voided_at" TIMESTAMP(3),
    "voided_by_id" TEXT,
    "void_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "time_clock_punches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "time_clock_profiles_member_id_key" ON "time_clock_profiles"("member_id");

-- CreateIndex
CREATE INDEX "time_clock_profiles_organization_id_idx" ON "time_clock_profiles"("organization_id");

-- CreateIndex
CREATE INDEX "time_clock_rules_organization_id_member_id_idx" ON "time_clock_rules"("organization_id", "member_id");

-- CreateIndex
CREATE INDEX "time_clock_punches_organization_id_member_id_punched_at_idx" ON "time_clock_punches"("organization_id", "member_id", "punched_at");

-- CreateIndex
CREATE INDEX "time_clock_punches_organization_id_punched_at_idx" ON "time_clock_punches"("organization_id", "punched_at");

-- AddForeignKey
ALTER TABLE "time_clock_profiles" ADD CONSTRAINT "time_clock_profiles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_clock_profiles" ADD CONSTRAINT "time_clock_profiles_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_clock_rules" ADD CONSTRAINT "time_clock_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_clock_rules" ADD CONSTRAINT "time_clock_rules_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_clock_punches" ADD CONSTRAINT "time_clock_punches_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_clock_punches" ADD CONSTRAINT "time_clock_punches_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

