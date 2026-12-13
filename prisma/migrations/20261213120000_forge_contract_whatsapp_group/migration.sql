-- Grupo do WhatsApp do cliente avisado pelo n8n (spec 0179, F2)
CREATE TYPE "ForgeContractGroupStatus" AS ENUM ('CREATED', 'FAILED');

ALTER TABLE "forge_contracts"
  ADD COLUMN "whatsapp_group_jid" TEXT,
  ADD COLUMN "whatsapp_group_name" TEXT,
  ADD COLUMN "whatsapp_group_invite_link" TEXT,
  ADD COLUMN "whatsapp_group_status" "ForgeContractGroupStatus",
  ADD COLUMN "whatsapp_group_error" TEXT,
  ADD COLUMN "is_client_in_whatsapp_group" BOOLEAN,
  ADD COLUMN "whatsapp_group_instance_id" TEXT,
  ADD COLUMN "whatsapp_group_updated_at" TIMESTAMP(3);

CREATE INDEX "forge_contracts_whatsapp_group_jid_idx" ON "forge_contracts"("whatsapp_group_jid");

ALTER TABLE "forge_contracts" ADD CONSTRAINT "forge_contracts_whatsapp_group_instance_id_fkey"
  FOREIGN KEY ("whatsapp_group_instance_id") REFERENCES "whatsapp_instances"("id") ON DELETE SET NULL ON UPDATE CASCADE;
