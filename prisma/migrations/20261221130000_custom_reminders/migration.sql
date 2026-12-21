-- Lembretes personalizados do FlowAstro (spec 0188). Só adiciona colunas; preenche empresa e status dos dados antigos.
-- CreateEnum
CREATE TYPE "ReminderOccurrenceStatus" AS ENUM ('SCHEDULED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "reminder_occurrences" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "delivered_at" TIMESTAMP(3),
ADD COLUMN     "external_message_id" TEXT,
ADD COLUMN     "read_at" TIMESTAMP(3),
ADD COLUMN     "reason" TEXT,
ADD COLUMN     "recipient_name" TEXT,
ADD COLUMN     "recipient_phone" TEXT,
ADD COLUMN     "status" "ReminderOccurrenceStatus" NOT NULL DEFAULT 'SCHEDULED',
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "reminders" ADD COLUMN     "organization_id" TEXT,
ADD COLUMN     "recipient_phones" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "template_language" TEXT,
ADD COLUMN     "template_name" TEXT,
ADD COLUMN     "template_params" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "title" TEXT;

-- CreateIndex
CREATE INDEX "reminder_occurrences_status_scheduled_at_idx" ON "reminder_occurrences"("status", "scheduled_at");

-- CreateIndex
CREATE INDEX "reminder_occurrences_external_message_id_idx" ON "reminder_occurrences"("external_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_occurrences_reminder_id_scheduled_at_recipient_pho_key" ON "reminder_occurrences"("reminder_id", "scheduled_at", "recipient_phone");

-- CreateIndex
CREATE INDEX "reminders_organization_id_is_active_idx" ON "reminders"("organization_id", "is_active");

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Backfill (spec 0188, D-8): empresa pelo funil, pelo lead ou pela ação.
UPDATE "reminders" r SET "organization_id" = t."organization_id"
FROM "tracking" t WHERE r."organization_id" IS NULL AND r."tracking_id" = t."id";

UPDATE "reminders" r SET "organization_id" = t."organization_id"
FROM "leads" l JOIN "tracking" t ON t."id" = l."tracking_id"
WHERE r."organization_id" IS NULL AND r."lead_id" = l."id";

UPDATE "reminders" r SET "organization_id" = a."organization_id"
FROM "actions" a WHERE r."organization_id" IS NULL AND r."action_id" = a."id" AND a."organization_id" IS NOT NULL;

UPDATE "reminders" r SET "organization_id" = t."organization_id"
FROM "conversations" c JOIN "tracking" t ON t."id" = c."tracking_id"
WHERE r."organization_id" IS NULL AND r."conversation_id" = c."id";

-- Ocorrências antigas: enviada vira SENT; o resto, SKIPPED (nunca ficam "programadas").
UPDATE "reminder_occurrences" SET "status" = CASE WHEN "sent" THEN 'SENT'::"ReminderOccurrenceStatus" ELSE 'SKIPPED'::"ReminderOccurrenceStatus" END;
