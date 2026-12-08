-- Spec 0175: o que acontece quando a proposta muda (coluna, tag, aviso à equipe e ao cliente).
-- CreateEnum
CREATE TYPE "ForgeEvent" AS ENUM ('SENT', 'VIEWED', 'ACCEPTED', 'REJECTED', 'SIGNED');

-- AlterTable
ALTER TABLE "forge_proposals" ADD COLUMN     "first_viewed_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "forge_event_rules" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "event" "ForgeEvent" NOT NULL,
    "tracking_id" TEXT,
    "status_id" TEXT,
    "tag_id" TEXT,
    "notify_team" BOOLEAN NOT NULL DEFAULT false,
    "notify_by_whatsapp" BOOLEAN NOT NULL DEFAULT false,
    "notify_by_email" BOOLEAN NOT NULL DEFAULT false,
    "recipient_user_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "team_message" TEXT,
    "notify_lead" BOOLEAN NOT NULL DEFAULT false,
    "lead_message" TEXT,
    "lead_template" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "forge_event_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "forge_event_rules_organization_id_event_key" ON "forge_event_rules"("organization_id", "event");

-- AddForeignKey
ALTER TABLE "forge_event_rules" ADD CONSTRAINT "forge_event_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forge_event_rules" ADD CONSTRAINT "forge_event_rules_tracking_id_fkey" FOREIGN KEY ("tracking_id") REFERENCES "tracking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forge_event_rules" ADD CONSTRAINT "forge_event_rules_status_id_fkey" FOREIGN KEY ("status_id") REFERENCES "status"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forge_event_rules" ADD CONSTRAINT "forge_event_rules_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- As 3 tags do fechamento (spec 0159) passam para as regras. As colunas antigas saem numa migration posterior (S9).
INSERT INTO "forge_event_rules" ("id", "organization_id", "event", "tag_id", "updated_at")
SELECT 'fer' || md5(random()::text || clock_timestamp()::text), fs."organization_id", 'ACCEPTED'::"ForgeEvent", fs."proposal_accepted_tag_id", CURRENT_TIMESTAMP
FROM "forge_settings" fs WHERE fs."proposal_accepted_tag_id" IS NOT NULL
ON CONFLICT ("organization_id", "event") DO NOTHING;

INSERT INTO "forge_event_rules" ("id", "organization_id", "event", "tag_id", "updated_at")
SELECT 'fer' || md5(random()::text || clock_timestamp()::text), fs."organization_id", 'REJECTED'::"ForgeEvent", fs."proposal_rejected_tag_id", CURRENT_TIMESTAMP
FROM "forge_settings" fs WHERE fs."proposal_rejected_tag_id" IS NOT NULL
ON CONFLICT ("organization_id", "event") DO NOTHING;

INSERT INTO "forge_event_rules" ("id", "organization_id", "event", "tag_id", "updated_at")
SELECT 'fer' || md5(random()::text || clock_timestamp()::text), fs."organization_id", 'SIGNED'::"ForgeEvent", fs."contract_signed_tag_id", CURRENT_TIMESTAMP
FROM "forge_settings" fs WHERE fs."contract_signed_tag_id" IS NOT NULL
ON CONFLICT ("organization_id", "event") DO NOTHING;
